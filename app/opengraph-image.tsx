import { ogContentType, ogSize, renderOg } from "@/lib/og";

// The link preview for every page that doesn't make its own.
export const alt = "Resume Room: write it all down once, send the right parts every time";
export const size = ogSize;
export const contentType = ogContentType;

export default function Image() {
  return renderOg("Write it all down once. Send the right parts every time.");
}
