import { Client } from "@atproto/lex";
import {
  PasswordSession,
  type SessionData,
} from "@atproto/lex-password-session";
import slugify from "@sindresorhus/slugify";
import { useKV } from "nitro/kv";
import pMemoize from "p-memoize";
import { ENV } from "varlock/env";

const botSessionStorage = useKV<SessionData>("botSession");

export const getBotClient = pMemoize(async () => {
  const session = await PasswordSession.login({
    service: ENV.BOT_ACCOUNT_PDS,
    identifier: ENV.BOT_ACCOUNT_IDENTIFIER,
    password: ENV.BOT_ACCOUNT_PASSWORD,

    onUpdated: (data) => botSessionStorage.setItem(slugify(data.did), data),
    onDeleted: (data) => botSessionStorage.removeItem(slugify(data.did)),
  });

  return new Client(session);
});

export const publicClient = new Client("https://public.api.bsky.app");
