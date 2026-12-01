import type { NextConfig } from "next";

const backendUrl =
  process.env.BACKEND_URL?.replace(/\/$/, "") || "http://localhost:5000";

const nextConfig: NextConfig = {
  reactCompiler: true,
  output: "standalone",
  async rewrites() {
    return [
      {
        source: "/api/onboarding/:path*",
        destination: `${backendUrl}/api/onboarding/:path*`,
      },
      {
        source: "/api/tracking/:path*",
        destination: `${backendUrl}/api/tracking/:path*`,
      },
      {
        source: "/api/member/:path*",
        destination: `${backendUrl}/api/member/:path*`,
      },
      {
        source: "/api/ai/:path*",
        destination: `${backendUrl}/api/ai/:path*`,
      },
      {
        source: "/api/partner/:path*",
        destination: `${backendUrl}/api/partner/:path*`,
      },
      {
        source: "/api/admin/:path*",
        destination: `${backendUrl}/api/admin/:path*`,
      },
      {
        source: "/api/billing/:path*",
        destination: `${backendUrl}/api/billing/:path*`,
      },
      {
        source: "/api/public/:path*",
        destination: `${backendUrl}/api/public/:path*`,
      },
      {
        source: "/api/auth/login",
        destination: `${backendUrl}/api/auth/login`,
      },
      {
        source: "/api/auth/register",
        destination: `${backendUrl}/api/auth/register`,
      },
      {
        source: "/api/auth/google",
        destination: `${backendUrl}/api/auth/google`,
      },
      {
        source: "/api/auth/me",
        destination: `${backendUrl}/api/auth/me`,
      },
      {
        source: "/api/auth/refresh",
        destination: `${backendUrl}/api/auth/refresh`,
      },
      {
        source: "/api/auth/logout",
        destination: `${backendUrl}/api/auth/logout`,
      },
      {
        source: "/api/auth/change-password",
        destination: `${backendUrl}/api/auth/change-password`,
      },
      {
        source: "/api/auth/sessions/:path*",
        destination: `${backendUrl}/api/auth/sessions/:path*`,
      },
      {
        source: "/api/auth/verify-email",
        destination: `${backendUrl}/api/auth/verify-email`,
      },
      {
        source: "/api/auth/resend-verification",
        destination: `${backendUrl}/api/auth/resend-verification`,
      },
      {
        source: "/api/auth/forgot-password",
        destination: `${backendUrl}/api/auth/forgot-password`,
      },
      {
        source: "/api/auth/reset-password",
        destination: `${backendUrl}/api/auth/reset-password`,
      },
      {
        source: "/api/auth/request-email-change",
        destination: `${backendUrl}/api/auth/request-email-change`,
      },
      {
        source: "/api/auth/confirm-email-change",
        destination: `${backendUrl}/api/auth/confirm-email-change`,
      },
    ];
  },
};

export default nextConfig;

