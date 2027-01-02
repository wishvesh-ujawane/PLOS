/**
 * Small made-up PDFs written by hand, so tests need no files. Each string is one page;
 * a line break starts a new line; an empty string is a page without text.
 */
export function makePdf(pages: string[], { locked = false } = {}): Uint8Array {
  const escape = (text: string) => text.replace(/[\\()]/g, "\\$&");
  const content = (text: string) =>
    text
      ? `BT /F1 12 Tf 72 720 Td ${text
          .split("\n")
          .map((line) => `(${escape(line)}) Tj 0 -14 Td`)
          .join(" ")} ET`
      : "";
  const kids = pages.map((_, i) => `${4 + i * 2} 0 R`).join(" ");
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    `<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    ...pages.flatMap((text, i) => {
      const stream = content(text);
      return [
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents ${5 + i * 2} 0 R /Resources << /Font << /F1 3 0 R >> >> >>`,
        `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
      ];
    }),
  ];
  // A password nobody knows: the values match no password, as for a locked file.
  if (locked) {
    const value = "ab".repeat(32);
    objects.push(`<< /Filter /Standard /V 1 /R 2 /O <${value}> /U <${value}> /P -4 >>`);
  }

  let file = "%PDF-1.4\n";
  const offsets = objects.map((object, i) => {
    const offset = file.length;
    file += `${i + 1} 0 obj\n${object}\nendobj\n`;
    return offset;
  });
  const xref = file.length;
  const entries = offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("");
  const id = "<00112233445566778899aabbccddeeff>";
  const trailer = [
    `/Size ${objects.length + 1}`,
    "/Root 1 0 R",
    ...(locked ? [`/Encrypt ${objects.length} 0 R /ID [${id} ${id}]`] : []),
  ].join(" ");
  file += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${entries}`;
  file += `trailer\n<< ${trailer} >>\nstartxref\n${xref}\n%%EOF\n`;
  return new Uint8Array(Buffer.from(file, "latin1"));
}
