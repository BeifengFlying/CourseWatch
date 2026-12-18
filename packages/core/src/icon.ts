// Legacy SVG URL wraps the exact 1024px PNG, not a second vector design.
export function iconSvg(png: Buffer) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024"><title>CourseWatch</title><image width="1024" height="1024" href="data:image/png;base64,${png.toString("base64")}"/></svg>\n`;
}
