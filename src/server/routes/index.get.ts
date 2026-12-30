import { getBotClient } from "#/atproto/client";
import { publicKeyMultibase } from "#/keys";
import * as plcdir from "#/orval.gen/plcdir";
import { assert } from "@std/assert";
import { defineHandler } from "nitro";

export default defineHandler(async () => {
  const did = (await getBotClient()).assertDid;

  const didDocResponse = await plcdir.resolveDid(did);
  assert(didDocResponse.status === 200);
  const { data: didDoc } = didDocResponse;

  const labelerKey = didDoc.verificationMethod?.find(
    (method) => method.id === `${did}#atproto_label`,
  );

  return labelerKey?.publicKeyMultibase === publicKeyMultibase
    ? "Correct!"
    : "The labeler key is missing or doesn't match, run `yarn generate-key`";
});
