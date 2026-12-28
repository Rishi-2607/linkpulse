import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  serverExternalPackages: ['@resvg/resvg-js'],
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
