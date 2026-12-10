import type { JobVersion } from "./recruitment";
import type { Bi } from "./recruitmentData";

export const posterStyles: Bi[] = [
  ["企业正式型", "Trang trọng"],
  ["一线招聘型", "Tuyển dụng trực tiếp"],
  ["专业技术型", "Chuyên môn"],
];
const escapeXml = (s: string) =>
  s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
const wrap = (s: string, size: number) => {
  const lines: string[] = [];
  let line = "";
  let width = 0;
  for (const ch of s) {
    const w = /[\u2e80-\uffff]/.test(ch) ? 1 : 0.55;
    if (ch === "\n" || width + w > size) {
      lines.push(line);
      line = "";
      width = 0;
    }
    if (ch !== "\n") {
      line += ch;
      width += w;
    }
  }
  if (line) lines.push(line);
  return lines;
};
export function posterSvg(
  title: Bi,
  v: JobVersion,
  style: number,
  language: "zh" | "vi" | "both",
) {
  const themes = [
    ["#173f35", "#f3f4e9", "#d8ed93"],
    ["#a94027", "#fff4e5", "#ffda81"],
    ["#183e52", "#edf3f5", "#8ad5d3"],
  ];
  const [ink, paper, accent] = themes[style] || themes[0];
  const lines: string[] = [];
  const languages = language === "both" ? [0, 1] : [language === "zh" ? 0 : 1];
  for (const i of languages) {
    lines.push(
      ...wrap(title[i], 18),
      "",
      ...wrap(
        i === 0
          ? "工作地点：" + v.company.location
          : "Địa điểm: " + v.company.location,
        32,
      ),
      "",
      ...v.criteria.slice(0, 3).flatMap((c) => wrap("• " + c.title[i], 32)),
      "",
      ...wrap(
        i === 0
          ? "薪资、福利、班次及联系方式：待企业确认"
          : "Lương, phúc lợi, ca và liên hệ: chờ xác nhận",
        32,
      ),
      "",
    );
  }
  const step = Math.min(37, Math.floor(735 / Math.max(lines.length - 1, 1)));
  const font = Math.min(25, step - 5);
  const decoration =
    style === 1
      ? `<rect width="900" height="180" fill="${ink}"/><path d="M700 180L900 180L900 380Z" fill="${accent}"/><rect x="30" y="225" width="9" height="760" fill="${ink}"/>`
      : style === 2
        ? `<defs><pattern id="grid" width="40" height="40" patternUnits="userSpaceOnUse"><path d="M40 0H0V40" fill="none" stroke="${ink}" stroke-opacity="0.08"/></pattern></defs><rect width="900" height="1040" fill="url(#grid)"/><path d="M40 190V1000M40 190H840" fill="none" stroke="${ink}" stroke-width="2"/><circle cx="40" cy="190" r="8" fill="${accent}"/><rect x="680" y="45" width="150" height="105" rx="4" fill="${ink}"/><text x="706" y="112" font-size="42" fill="${accent}">01</text>`
        : `<circle cx="850" cy="110" r="230" fill="${accent}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="1200" viewBox="0 0 900 1200"><rect width="900" height="1200" fill="${paper}"/>${decoration}<path d="M0 1040 L900 1040 L900 1200 L0 1200Z" fill="${ink}"/><g font-family="'Microsoft YaHei','Be Vietnam Pro','Noto Sans SC',sans-serif" fill="${ink}"><text x="70" y="100" fill="${style === 1 ? paper : ink}" font-size="45" font-weight="700">BGOne</text><text x="70" y="150" fill="${style === 1 ? paper : ink}" font-size="19">RECRUITMENT / V${v.version} · SIMULATION</text>${lines.map((line, index) => `<text x="70" y="${235 + index * step}" font-size="${index === 0 ? Math.min(36, font + 5) : font}" font-weight="${index === 0 ? 700 : 400}">${escapeXml(line)}</text>`).join("")}<text x="70" y="1110" fill="${paper}" font-size="24">模拟招聘 · Không phải tin tuyển dụng thật</text><text x="70" y="1150" fill="${paper}" font-size="19">BGOne · 文字标识 / Nhãn chữ · ${escapeXml(posterStyles[style]?.[0] || "")}</text></g></svg>`;
}
export async function downloadPoster(svg: string, name: string) {
  await document.fonts.ready;
  const url = URL.createObjectURL(
    new Blob([svg], { type: "image/svg+xml;charset=utf-8" }),
  );
  try {
    const image = new Image();
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () =>
        reject(new Error("PNG 导出失败 / Xuất PNG thất bại"));
      image.src = url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = 900;
    canvas.height = 1200;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas unavailable");
    ctx.drawImage(image, 0, 0);
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error("PNG unavailable"))),
        "image/png",
      ),
    );
    const pngUrl = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = pngUrl;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(pngUrl), 1000);
  } finally {
    URL.revokeObjectURL(url);
  }
}
