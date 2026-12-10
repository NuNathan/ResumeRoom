import type { MetadataRoute } from "next";

/** Lets Android and other browsers use the full-size logo when someone adds Resume Room to their home screen. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Resume Room",
    short_name: "Resume Room",
    start_url: "/",
    display: "standalone",
    background_color: "#ffffff",
    icons: [
      { src: "/images/android-chrome-192x192.png", sizes: "192x192", type: "image/png" },
      { src: "/images/android-chrome-512x512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
