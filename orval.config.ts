import { defineConfig } from "orval";

export default defineConfig({
  plcdir: {
    input: {
      target: "https://web.plc.directory/api/plc-server-openapi3.yaml",
      override: {
        // The upstream spec has some mistakes that fail validation
        transformer: (spec: any) => {
          // `description` is not allowed in media type objects
          delete spec.paths["/export"].get.responses["200"].content[
            "application/jsonlines"
          ].description;

          // `cid` is not a valid type
          spec.components.schemas.LogEntry.properties.cid.type = "string";

          return spec;
        },
      },
    },
    output: {
      target: "src/orval.gen/plcdir.ts",
      client: "fetch",
      baseUrl: "https://plc.directory",
    },
  },
});
