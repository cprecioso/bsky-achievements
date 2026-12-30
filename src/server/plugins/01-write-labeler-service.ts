import { getBotClient } from "#/atproto/client";
import * as lex from "#/lexicons.gen/index";
import { definePlugin } from "nitro";

export default definePlugin(async () => {
  const client = await getBotClient();

  const labels: lex.com.atproto.label.defs.LabelValueDefinition[] = [
    {
      identifier: "my-test-label",
      blurs: "none",
      locales: [
        {
          name: "My Test Label",
          description: "This is just a test",
          lang: "en",
        },
      ],
      severity: "none",
    },
  ];

  await client.put(
    lex.app.bsky.labeler.service,
    {
      subjectTypes: ["account"],
      // @ts-expect-error createdAt is expected to be a specific string format, but toISOString() returns a regular `string` type
      createdAt: new Date().toISOString(),
      policies: {
        labelValues: labels.map((label) => label.identifier),
        labelValueDefinitions: labels,
      },
      reasonTypes: [],
    },
    { rkey: "self" },
  );
});
