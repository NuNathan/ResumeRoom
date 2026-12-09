/** mammoth's prebuilt browser bundle, which the app ships; same API as the package. */
declare module "mammoth/mammoth.browser.js" {
  const mammoth: typeof import("mammoth");
  export default mammoth;
}
