(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.LetterCore = factory();
})(typeof self !== "undefined" ? self : this, function () {
  // Positions in millimetres from the TOP-LEFT of an A4 page.
  // If text lands slightly off: x moves right, y moves down.
  const POS = {
    teaching: {
      name: [70, 86.5],
      tick_dste: [14.3, 105.1],
      tick_dte: [14.3, 111.0],
    },
    tvet: { name: [70, 93.0], department: [70, 106.7], course: [70, 120.6] },
    app_no: [68, 75.0],
    app_page: 3,
  };

  function clean(s) {
    return String(s || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^\x20-\x7E]/g, "");
  }

  function templateFor(department) {
    return department === "Teaching"
      ? "letter_teaching.pdf"
      : "letter_tvet.pdf";
  }

  function letterFilename(app) {
    return (
      "Admission Letter - " +
      clean(app.full_name).replace(/[^A-Za-z0-9 \-]/g, "") +
      ".pdf"
    );
  }

  async function stampLetter(PDFLib, templateBytes, app) {
    const { PDFDocument, StandardFonts, rgb } = PDFLib;
    const pdf = await PDFDocument.load(templateBytes, {
      ignoreEncryption: true,
    });
    const font = await pdf.embedFont(StandardFonts.HelveticaBold);
    const pages = pdf.getPages();
    const colour = rgb(0.08, 0.12, 0.27);

    function write(page, pos, text, size, maxW) {
      size = size || 12;
      maxW = maxW || 125;
      const { width, height } = page.getSize();
      const sx = width / 210,
        sy = height / 297;
      text = clean(text);
      while (size > 7 && font.widthOfTextAtSize(text, size) > maxW * sx)
        size -= 0.5;
      page.drawText(text, {
        x: pos[0] * sx,
        y: height - pos[1] * sy,
        size: size,
        font: font,
        color: colour,
      });
    }

    function tick(page, pos) {
      const { width, height } = page.getSize();
      const sx = width / 210,
        sy = height / 297;
      const P = (x, y) => ({ x: x * sx, y: height - y * sy });
      const [x, y] = pos;
      page.drawLine({
        start: P(x, y + 1.8),
        end: P(x + 1.4, y + 3.2),
        thickness: 1.6,
        color: rgb(0, 0, 0),
      });
      page.drawLine({
        start: P(x + 1.4, y + 3.2),
        end: P(x + 3.6, y + 0.2),
        thickness: 1.6,
        color: rgb(0, 0, 0),
      });
    }

    const first = pages[0];
    if (app.department === "Teaching") {
      write(first, POS.teaching.name, String(app.full_name).toUpperCase());
      tick(
        first,
        /secondary/i.test(app.course_name)
          ? POS.teaching.tick_dste
          : POS.teaching.tick_dte,
      );
    } else {
      write(first, POS.tvet.name, String(app.full_name).toUpperCase());
      write(first, POS.tvet.department, String(app.department).toUpperCase());
      write(first, POS.tvet.course, String(app.course_name).toUpperCase());
    }

    const formPage = pages[POS.app_page - 1];
    if (formPage) write(formPage, POS.app_no, app.ref_no, 12, 70);

    return await pdf.save();
  }

  return { POS, stampLetter, templateFor, letterFilename };
});
