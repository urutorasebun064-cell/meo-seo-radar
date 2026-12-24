/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // next dev and next build must not share a dist directory.
  // A shared .next makes `npm run build` fail with
  // "Cannot find module for page: /api/analyze".
  distDir: process.env.NODE_ENV === "development" ? ".next-dev" : ".next",
};
module.exports = nextConfig;
