/** @type {import('next').NextConfig} */
const nextConfig = {
  // next lint skips scripts/ unless it is listed; app and components are the
  // directories it checks by default.
  eslint: { dirs: ['app', 'components', 'scripts'] },
  // The DSi lived at /dsi while it was being built. It is / now; old links
  // (and ?view=plain) carry over, the query string comes along on its own.
  async redirects() {
    return [
      { source: '/dsi', destination: '/', permanent: true },
      // The first portfolio lived at /classic until it was retired. It and
      // anything under it go to the home page.
      { source: '/classic/:path*', destination: '/', permanent: true },
      // The 3D DSi was a prototype at /lab/dsi-3d before it became the home page.
      { source: '/lab/dsi-3d', destination: '/', permanent: true },
    ]
  },
  // Plain view is its own static page, so / needn't read the query and can be
  // served static too. The URL stays /?view=plain.
  async rewrites() {
    return {
      beforeFiles: [{ source: '/', has: [{ type: 'query', key: 'view', value: 'plain' }], destination: '/plain' }],
    }
  },
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'i.scdn.co',
      },
    ],
  },
}

module.exports = nextConfig
