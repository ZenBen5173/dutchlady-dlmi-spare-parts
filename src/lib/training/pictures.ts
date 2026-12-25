/** The small copy of a training picture (see scripts/pictures.mjs). */
export const small = (src: string) => src.replace(".webp", "-s.webp");
/** Lets the browser choose the copy that fits the screen. */
export const both = (src: string) => `${small(src)} 480w, ${src} 1120w`;
