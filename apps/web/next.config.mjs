/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  transpilePackages: ['@msfm/shared'],
  async rewrites() {
    const apiInternal = process.env.API_INTERNAL_URL;
    if (apiInternal) {
      return [
        {
          source: '/api/v1/:path*',
          destination: `${apiInternal}/api/v1/:path*`,
        },
      ];
    }
    if (process.env.NODE_ENV === 'development') {
      return [
        {
          source: '/api/v1/:path*',
          destination: 'http://127.0.0.1:4000/api/v1/:path*',
        },
      ];
    }
    return [];
  },
};

export default nextConfig;
