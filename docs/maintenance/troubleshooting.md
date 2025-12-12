# Troubleshooting Guide

Common issues and their solutions for GitPortrait development and production.

## Development Issues

### Application Won't Start

#### Port Already in Use

**Symptom**: Error `EADDRINUSE` or "Address already in use"

**Solution**:

```bash
# Find and kill process on port 3000 (client)
lsof -ti:3000 | xargs kill -9

# Find and kill process on port 8787 (API)
lsof -ti:8787 | xargs kill -9

# Or use the clean start script
yarn dev:fresh
```

#### Database Tables Missing

**Symptom**: Error `D1_ERROR: no such table: session`

**Solution**:

```bash
# Apply database migrations
yarn db:push

# If that fails, reset the database
rm -rf .wrangler
yarn db:push
```

#### Module Resolution Errors

**Symptom**: `Cannot find module '@/lib/...'`

**Solution**:

1. Check Vite aliases in `vite.config.ts`
2. Ensure the file exists at the expected path
3. Clear Vite cache:

```bash
rm -rf node_modules/.vite
yarn dev
```

### Authentication Issues

#### OAuth Redirect Loop

**Symptom**: Infinite redirect between app and GitHub

**Causes & Solutions**:

| Cause                   | Solution                                                             |
| ----------------------- | -------------------------------------------------------------------- |
| Wrong `APP_URL`         | Set `APP_URL=http://localhost:3000` in `.dev.vars`                   |
| Mismatched callback URL | Verify GitHub OAuth app callback matches `/api/auth/callback/github` |
| Cookie issues           | Clear browser cookies and try again                                  |

#### Session Not Persisting

**Symptom**: User logged out after page refresh

**Solutions**:

1. Check `BETTER_AUTH_SECRET` is set in `.dev.vars`
2. Verify cookie settings match the domain
3. Check browser dev tools → Application → Cookies

### API Errors

#### 500 Internal Server Error

**Debug Steps**:

1. Check terminal for error details
2. View Wrangler logs:

```bash
# In development
# Errors appear in the yarn dev terminal

# In production
wrangler tail --format pretty
```

3. Common causes:
   - Missing environment variables
   - Database connection issues
   - Unhandled exceptions

#### CORS Errors

**Symptom**: `Access-Control-Allow-Origin` errors in browser

**Solution**:

Ensure CORS middleware is configured in `worker.ts`:

```typescript
import { cors } from "hono/cors";

app.use(
  "*",
  cors({
    origin: "*",
    credentials: true,
  })
);
```

### Hot Reload Not Working

#### Frontend Changes Not Reflected

**Solutions**:

1. Check Vite dev server is running
2. Clear browser cache (Cmd+Shift+R)
3. Restart dev server:

```bash
yarn dev:fresh
```

#### Backend Changes Not Reflected

**Solutions**:

1. Ensure `yarn dev:api` is running with watch mode
2. Check for TypeScript errors in terminal
3. Manually rebuild worker:

```bash
yarn build:worker
```

## Production Issues

### Deployment Failures

#### Worker Build Fails

**Common Causes**:

| Error             | Solution                               |
| ----------------- | -------------------------------------- |
| Import resolution | Check all paths use correct aliases    |
| Missing exports   | Verify `src/services/index.ts` exports |
| Type errors       | Run `yarn typecheck` locally first     |

#### Secrets Not Available

**Symptom**: `env.GITHUB_CLIENT_ID is undefined`

**Solution**:

```bash
# Verify secrets are set
wrangler secret list

# Re-set if needed
wrangler secret put GITHUB_CLIENT_ID
```

### Database Issues

#### D1 Query Errors

**Debug**:

```bash
# Check database status
wrangler d1 info gitportrait-db

# Run test query
wrangler d1 execute gitportrait-db --remote --command="SELECT COUNT(*) FROM user"
```

#### Migration Failures

**Solution**:

```bash
# Generate fresh migration
yarn db:generate

# Apply to production
wrangler d1 execute gitportrait-db --remote --file=./drizzle/XXXX_migration.sql
```

### Performance Issues

#### Slow API Responses

**Debug**:

1. Check Cloudflare analytics for CPU time
2. Look for slow database queries
3. Verify KV cache is working

**Solutions**:

- Add caching for expensive operations
- Optimize database queries with indexes
- Use KV for frequently accessed data

#### High Error Rate

**Debug**:

```bash
# Tail logs filtering for errors
wrangler tail --status error
```

**Common fixes**:

- Rate limiting on GitHub API
- Database connection limits
- Memory issues with large payloads

## Error Reference

### Common Error Codes

| Code           | Meaning                   | Solution                          |
| -------------- | ------------------------- | --------------------------------- |
| `AUTH_ERROR`   | Authentication failed     | Re-authenticate user              |
| `GITHUB_ERROR` | GitHub API issue          | Check rate limits, token validity |
| `DB_ERROR`     | Database operation failed | Check D1 status, run migrations   |
| `RATE_LIMITED` | Too many requests         | Wait for rate limit reset         |

### GitHub API Rate Limits

**Check current limits**:

```bash
curl -H "Authorization: Bearer $TOKEN" \
  https://api.github.com/rate_limit
```

**Solutions**:

- Implement caching (KV)
- Use conditional requests (ETag)
- Queue non-urgent requests

## Debugging Tools

### Browser DevTools

1. **Network tab**: Check API requests/responses
2. **Application tab**: Inspect cookies, localStorage
3. **Console tab**: JavaScript errors

### Wrangler Commands

```bash
# Real-time logs
wrangler tail

# Filter by status
wrangler tail --status error

# Check deployment
wrangler deployments list

# Rollback
wrangler rollback
```

### Database Inspection

```bash
# List tables
wrangler d1 execute DB --command="SELECT name FROM sqlite_master WHERE type='table'"

# Query data
wrangler d1 execute DB --command="SELECT * FROM user LIMIT 5"
```

## Architecture Migration Issues

When migrating code from the original Next.js project, common issues include:

### Next.js Specific Code in Client

**Symptom**: `process is not defined` or `Cannot find module 'next/...'`

**Solution**: See [Migration Checklist](../guides/migration-checklist.md) for complete list of changes needed:

- Replace `process.env` with `import.meta.env`
- Replace `next/router` with `react-router-dom`
- Replace `next/image` with native `<img>` tags
- Replace `next/dynamic` with React `lazy`
- Replace `next-auth/react` with `@/hooks/use-auth`
- Remove `"use client"` directives

### Dynamic Import Path Mismatch

**Symptom**: `Failed to resolve import` for lazy-loaded components

**Solution**: Ensure import paths match actual file names exactly (case-sensitive):

```typescript
// ❌ File is ProfileContributePage.tsx, but import uses kebab-case
lazy(() => import("./profile-contribute-page"));

// ✅ Match the actual file name
lazy(() => import("./ProfileContributePage"));
```

### API Endpoint Not Found

**Symptom**: 404 errors for API calls

**Solution**: Check the Hono route mounting in `src/api/routes/index.ts` and verify paths match client expectations.

## Getting Help

1. Check existing [GitHub Issues](https://github.com/tower1229/gitportrait/issues)
2. Search error message in codebase
3. Review [Cloudflare Workers docs](https://developers.cloudflare.com/workers/)
4. Review [Better Auth docs](https://www.better-auth.com/)
5. Check [Migration Checklist](../guides/migration-checklist.md) for architecture-specific issues

## Related Documentation

- [Development Guide](../guides/development.md)
- [Deployment Guide](../guides/deployment.md)
- [Performance Optimization](./performance.md)
- [Migration Checklist](../guides/migration-checklist.md)
