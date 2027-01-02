import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { AttachFiles } from "./AttachFiles";
import { FilesProvider } from "./files-enabled";
import { useFileQueue } from "./use-file-queue";

function Box() {
  return React.createElement(AttachFiles, { queue: useFileQueue() });
}

const html = (enabled: boolean) =>
  renderToStaticMarkup(
    React.createElement(
      FilesProvider,
      // The children follow as an argument; the cast only satisfies the props' type.
      { enabled } as React.ComponentProps<typeof FilesProvider>,
      React.createElement(Box),
    ),
  );

it("shows no button and no file picker where the server can't keep files", () => {
  expect(html(false)).not.toMatch(/Add file|type="file"/);
  expect(html(true)).toMatch(/type="file"/);
  expect(html(true)).toContain("Add file");
});
