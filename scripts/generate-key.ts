import * as lex from "#/lexicons.gen/index";
import * as plcdir from "#/orval.gen/plcdir";
import { Secp256k1Keypair } from "@atproto/crypto";
import { Client, XrpcResponseError, l } from "@atproto/lex";
import {
  LexAuthFactorError,
  PasswordSession,
} from "@atproto/lex-password-session";
import * as p from "@clack/prompts";
import { assert } from "@std/assert";

const LABELER_KEY_ID = "atproto_label";
const PDS_SERVICE_ID = "atproto_pds";
const LABELER_SERVICE_ID = "atproto_labeler";

type PlcData = {
  /** Map of key ID to `did:key` */
  verificationMethods: Record<string, string>;
  services: Record<string, { type: string; endpoint: string }>;
};

class CancelledError extends Error {}

p.intro("Set up the labeler identity");
try {
  await main();
} catch (error) {
  if (error instanceof CancelledError) {
    p.cancel("Cancelled, the DID document was not changed");
  } else {
    p.cancel(error instanceof Error ? error.message : String(error));
  }
  process.exitCode = 1;
}

async function main() {
  const did = await resolveIdentifier(await askText("Handle or DID"));
  const { verificationMethods, services } = await getPlcData(did);
  const pds = services[PDS_SERVICE_ID]?.endpoint;
  assert(pds, `${did} has no PDS`);
  p.log.step(`Logging in to ${pds} as ${did}`);

  await using session = await login(pds, did);
  const client = new Client(session);

  const { keypair, generatedPrivateKey } = await askKeypair();
  const currentKey = verificationMethods[LABELER_KEY_ID];
  const isSameKey = currentKey === keypair.did();
  if (currentKey && !isSameKey) {
    p.log.warn(
      `${did} already has a different labeler key: ${currentKey}\nReplacing it invalidates all the labels signed with it.`,
    );
  }

  const currentEndpoint = services[LABELER_SERVICE_ID]?.endpoint;
  const endpoint = await askEndpoint(currentEndpoint);
  if (isSameKey && currentEndpoint === endpoint) {
    p.outro("The DID document is already up to date");
    return;
  }

  const keyAction = isSameKey ? "Keep" : currentKey ? "Replace" : "Add";
  await confirm(
    `${keyAction} #${LABELER_KEY_ID} and set #${LABELER_SERVICE_ID} to ${endpoint} on ${did}?`,
  );

  p.log.info(`Public key: ${keypair.did()}`);
  if (generatedPrivateKey) {
    // Printed before submitting, so that we can't publish a key and then lose it
    p.log.info("Private key, set it as BOT_ACCOUNT_PRIVATE_KEY:");
    console.log(generatedPrivateKey);
    await confirm("Have you saved the private key?");
  }

  // The PDS holds the rotation key, so it has to sign the operation for us. It
  // only does so with a token that it sends to the account's email.
  await client.call(lex.com.atproto.identity.requestPlcOperationSignature);
  p.log.step("The PDS has sent a token to the account's email");

  // The PDS carries over any omitted field from the last operation, but replaces
  // the ones we send wholesale, so we need to include the existing entries.
  const operation = await signOperation(client, {
    verificationMethods: {
      ...verificationMethods,
      [LABELER_KEY_ID]: keypair.did(),
    },
    services: {
      ...services,
      [LABELER_SERVICE_ID]: { type: "AtprotoLabeler", endpoint },
    },
  });
  await client.call(lex.com.atproto.identity.submitPlcOperation, { operation });

  p.log.success(`#${LABELER_KEY_ID} is now ${keypair.did()}`);
  p.log.success(`#${LABELER_SERVICE_ID} is now ${endpoint}`);
  p.outro("Done");
}

async function resolveIdentifier(identifier: string) {
  if (l.isDidString(identifier)) return identifier;

  const handle = identifier.replace(/^@/, "");
  assert(l.isHandleString(handle), `Invalid handle: ${handle}`);
  const { did } = await new Client("https://public.api.bsky.app").call(
    lex.com.atproto.identity.resolveHandle,
    { handle },
  );
  return did;
}

async function login(service: string, identifier: string) {
  const options = {
    service,
    identifier,
    password: await askPassword("Password (not an app password)"),
  };

  try {
    return await PasswordSession.login(options);
  } catch (error) {
    if (!(error instanceof LexAuthFactorError)) throw error;
    const authFactorToken = await askText("Two-factor code (from email)");
    return await PasswordSession.login({ ...options, authFactorToken });
  }
}

async function askKeypair() {
  const answer = await p.password({
    message: "Private key (hex, leave empty to generate a new one)",
    validate: (value) =>
      !value?.trim() || /^[0-9a-f]{64}$/i.test(value.trim())
        ? undefined
        : "Must be 64 hex characters",
  });
  if (p.isCancel(answer)) throw new CancelledError();

  const privateKey = answer?.trim().toLowerCase();
  if (privateKey) {
    return { keypair: await Secp256k1Keypair.import(privateKey) };
  }

  const keypair = await Secp256k1Keypair.create({ exportable: true });
  const generatedPrivateKey = (await keypair.export()).toHex();
  return { keypair, generatedPrivateKey };
}

async function getPlcData(did: string) {
  const response = await plcdir.getPlcData(did);
  assert(response.status === 200, `Could not fetch PLC data for ${did}`);

  // The upstream OpenAPI spec doesn't declare a body for this endpoint
  const data = response.data as unknown as PlcData;
  assert(
    data.verificationMethods && data.services,
    `Unexpected PLC data for ${did}`,
  );

  return data;
}

async function signOperation(client: Client, changes: PlcData) {
  while (true) {
    const token = await askText("PLC operation token (from email)");
    try {
      const { operation } = await client.call(
        lex.com.atproto.identity.signPlcOperation,
        { token, ...changes },
      );
      return operation;
    } catch (error) {
      const isInvalidToken =
        error instanceof XrpcResponseError && error.error === "InvalidToken";
      if (!isInvalidToken) throw error;
      p.log.error("Invalid token, try again");
    }
  }
}

async function askEndpoint(currentEndpoint?: string) {
  const answer = await p.text({
    message: "Public URL of the labeler",
    placeholder: "https://labeler.example.com",
    initialValue: currentEndpoint,
    validate: (value) => {
      const url = URL.parse(value?.trim() ?? "");
      if (url?.protocol !== "https:") return "Must be an https:// URL";
      if (url.href !== `${url.origin}/`) return "Must not include a path";
      return undefined;
    },
  });
  if (p.isCancel(answer)) throw new CancelledError();
  // Without the trailing slash
  return new URL(answer.trim()).origin;
}

async function askPassword(message: string) {
  const answer = await p.password({
    message,
    validate: (value) => (value ? undefined : "Required"),
  });
  if (p.isCancel(answer)) throw new CancelledError();
  return answer;
}

async function askText(message: string) {
  const answer = await p.text({
    message,
    validate: (value) => (value?.trim() ? undefined : "Required"),
  });
  if (p.isCancel(answer)) throw new CancelledError();
  return answer.trim();
}

async function confirm(message: string) {
  const answer = await p.confirm({ message, initialValue: false });
  if (p.isCancel(answer) || !answer) throw new CancelledError();
}
