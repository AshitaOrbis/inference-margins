/* tests/annex-latex-rendering.test.mjs — regression tests for research annex LaTeX rendering.
 *
 * Verifies that:
 * 1. A display equation \[ ... \] spread over several lines with a line holding only "="
 *    produces no heading and stays one math block with its formula text intact.
 * 2. Inline \( ... \) with underscores and asterisks survives with those characters intact,
 *    without being consumed as Markdown emphasis (<em>/<strong>).
 * 3. Currency figures like "$2.50/Mtok" and fenced code blocks containing \[ are left untouched.
 * 4. A page without LaTeX renders byte-identically to plain marked output.
 * 5. build-research-html.mjs exports the protection renderer function.
 */
import { marked } from "marked";
import { readFileSync } from "node:fs";
import * as builder from "../build-research-html.mjs";

let passes = 0, fails = 0;
const check = (name, cond, detail = "") => {
  if (cond) {
    passes++;
    console.log("PASS  " + name);
  } else {
    fails++;
    console.log("FAIL  " + name + (detail ? "  — " + detail : ""));
  }
};

// Exercise the exported protection code in build-research-html.mjs;
// if run against the original builder where the export is missing, fall back to its
// inline marked call so assertions can execute and fail with descriptive diagnostics.
const render = typeof builder.renderResearchMarkdown === "function"
  ? builder.renderResearchMarkdown
  : (md) => marked.parse(md.replace(/~/g, "\\~"), { gfm: true });

check("builder exports renderResearchMarkdown function",
  typeof builder.renderResearchMarkdown === "function",
  "build-research-html.mjs does not export renderResearchMarkdown");

/* 1. Display equation \[ ... \] spread over several lines with a line holding only "=" */
const displaySource = [
  "Before formula.",
  "",
  "\\[",
  "\\Phi(L)",
  "=",
  "2P_{\\rm active}",
  "+",
  "2N_LN_H(d_{qk}+d_v)L",
  "\\]",
  "",
  "After formula.",
].join("\n");
const displayHtml = render(displaySource);

check("display equation with '=' produces no heading (<h1..h6>)",
  !/<h[1-6]\b/i.test(displayHtml),
  `found heading in output: ${displayHtml}`);

check("display equation stays one math block in an element with a math class",
  (displayHtml.match(/<div class="[^"]*\bmath\b[^"]*"/g) || []).length === 1 &&
  !displayHtml.includes("<p><div class=\"math"),
  `expected exactly 1 math block div: ${displayHtml}`);

check("display equation retains formula text intact",
  displayHtml.includes("\\Phi(L)") &&
  displayHtml.includes("2P_{\\rm active}") &&
  displayHtml.includes("2N_LN_H(d_{qk}+d_v)L"),
  `formula text missing or altered: ${displayHtml}`);

/* 2. Inline \( ... \) with underscores and asterisks survives with those characters */
const inlineSource = "The parameter \\(n_{\\text{train}}=1\\) and variance bound \\(P_{\\rm active}*L\\) survive.";
const inlineHtml = render(inlineSource);

check("inline math survives with underscores and asterisks in math spans",
  inlineHtml.includes('<span class="math math-inline">n_{\\text{train}}=1</span>') &&
  inlineHtml.includes('<span class="math math-inline">P_{\\rm active}*L</span>'),
  `inline math spans missing or altered: ${inlineHtml}`);

check("inline math characters are not eaten as emphasis (no <em> or <strong>)",
  !inlineHtml.includes("<em>") && !inlineHtml.includes("<strong>"),
  `found emphasis tag in inline math output: ${inlineHtml}`);

/* 3. A dollar amount such as "$2.50/Mtok" and a fenced code block containing \\[ are left untouched */
const untouchedSource = [
  "The serving price is $2.50/Mtok at scale.",
  "",
  "```text",
  "const lookup = array\\[0\\];",
  "```",
].join("\n");
const untouchedHtml = render(untouchedSource);

check("dollar amount such as $2.50/Mtok is left untouched",
  untouchedHtml.includes("$2.50/Mtok"),
  `dollar figure altered: ${untouchedHtml}`);

check("fenced code block containing \\[ is left untouched",
  untouchedHtml.includes("const lookup = array\\[0\\];"),
  `code block altered: ${untouchedHtml}`);

check("no math elements created for currency or fenced code block",
  !untouchedHtml.includes('class="math'),
  `spurious math class in currency or code output: ${untouchedHtml}`);

/* 4. A page without any LaTeX renders byte-identically to plain marked output */
const plainSource = [
  "# Document Title",
  "",
  "A standard paragraph discussing ~¥50B (~$7.4B) investments without formulas.",
  "",
  "- First list item with **bold** text",
  "- Second list item with `inline code`",
  "",
  "| Column A | Column B |",
  "|---|---|",
  "| Alpha | Beta |",
  "",
  "> A blockquote with citations.",
].join("\n");
const expectedPlain = marked.parse(plainSource.replace(/~/g, "\\~"), { gfm: true });
const actualPlain = render(plainSource);

check("page without any LaTeX renders byte-identically to plain marked output",
  actualPlain === expectedPlain,
  "rendered HTML differs from plain marked output");

// Literal examples must never be mistaken for internal replacement tokens.
const literalSource = "IMLATEX IMCODEBLOCK0TOKEN IMMATHINLINE0TOKEN <div data-math-slot=\"0\"></div>";
check("authored placeholder examples survive byte-identically",
  render(literalSource) === marked.parse(literalSource, { gfm: true }));
const escapedMath = render(String.raw`\[x < y & z > 0\]`);
check("formula HTML metacharacters are escaped",
  escapedMath.includes("x &lt; y &amp; z &gt; 0") && !escapedMath.includes("x < y"));
const codeMath = "`\\(x_1\\)`\n\n```text\n\\[\nx_1\n=\ny_2\n\\]\n```\n";
check("complete inline and display delimiters in code stay literal",
  render(codeMath) === marked.parse(codeMath, { gfm: true }));

// Read the actual generated site bytes, not only a synthetic exported renderer.
const annexHeadings = {
  "consult-roofline-verbatim": 10,
  "dive-replication-blinded": 8,
  "dive-tpu": 10,
  "gptpro-consult-anthropic-verbatim": 8,
  "dive-trainium": 8,
};
for (const [slug, count] of Object.entries(annexHeadings)) {
  const page = readFileSync(new URL(`../site/research/${slug}.html`, import.meta.url), "utf8");
  check(`${slug} has its real headings, without Setext formula headings`,
    (page.match(/<h1\b/g) || []).length === count);
  check(`${slug} carries protected math and no TeX heading`,
    page.includes('class="math') && !([...page.matchAll(/<h[1-6]\b[^>]*>[\s\S]*?<\/h[1-6]>/g)]
      .some(m => /\\(?:frac|text|Phi|mathrm|underbrace)\b/.test(m[0]))));
}

console.log(`\n${passes} passed, ${fails} failed`);
if (fails) {
  console.log("ANNEX-LATEX-RENDERING CHECKS FAIL");
  process.exit(1);
}
console.log("ALL ANNEX-LATEX-RENDERING CHECKS PASS");
