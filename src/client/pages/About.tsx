import { Link } from "react-router-dom";

export default function About() {
  return (
    <div className="min-h-screen bg-base-100">
      <div className="container mx-auto px-4 py-8">
        <div className="flex items-center justify-between mb-8">
          <h1 className="text-3xl font-bold">About GitPortrait</h1>
          <Link to="/" className="btn btn-ghost">
            ← Back to Home
          </Link>
        </div>

        <div className="prose prose-lg max-w-3xl">
          <p>
            GitPortrait is a beautiful GitHub profile card generator that helps
            developers showcase their contributions and skills.
          </p>

          <h2>Features</h2>
          <ul>
            <li>Multiple card templates</li>
            <li>AI-powered profile descriptions</li>
            <li>Custom backgrounds</li>
            <li>Share links with QR codes</li>
            <li>Contribution statistics</li>
          </ul>

          <h2>Technology Stack</h2>
          <ul>
            <li>Hono - Web framework</li>
            <li>React - Frontend library</li>
            <li>Cloudflare Workers - Serverless runtime</li>
            <li>D1 - SQLite database</li>
            <li>R2 - Object storage</li>
            <li>Better Auth - Authentication</li>
          </ul>
        </div>
      </div>
    </div>
  );
}
