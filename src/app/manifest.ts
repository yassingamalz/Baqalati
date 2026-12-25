import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Baqalti بقالتي",
    short_name: "بقالتي",
    start_url: "/pos",
    display: "standalone",
    background_color: "#eff3f8",
    theme_color: "#14203a",
    icons: [
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
    ],
  };
}
