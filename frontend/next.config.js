const isDesktopBuild = process.env.NEXT_DESKTOP_BUILD === "1";

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  env: {
    NEXT_PUBLIC_API_URL: isDesktopBuild ? "" : process.env.NEXT_PUBLIC_API_URL,
  },
  ...(isDesktopBuild
    ? {
        output: "export",
        images: {
          unoptimized: true,
        },
      }
    : {}),
};

module.exports = nextConfig;
