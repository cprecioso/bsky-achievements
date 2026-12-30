import { formatMultikey, Secp256k1Keypair } from "@atproto/crypto";
import { ENV } from "varlock/env";

export const keypair = await Secp256k1Keypair.import(
  ENV.BOT_ACCOUNT_PRIVATE_KEY,
);

export const publicKeyMultibase = formatMultikey(
  keypair.jwtAlg,
  keypair.publicKeyBytes(),
);
