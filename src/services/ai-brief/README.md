# AI Brief Service

AI-powered analysis and brief generation for GitHub profiles.

## Architecture

```
ai-brief/
├── clients/           # LLM Client implementations
│   ├── types.ts       # Core types and interfaces
│   ├── openrouter.ts  # OpenRouter client
│   ├── aigateway.ts   # AI Gateway client
│   └── factory.ts     # LLMClientFactory
├── pipeline/          # Three-stage analysis pipeline
│   ├── types.ts       # Pipeline I/O types
│   ├── base-module.ts # Base class for modules
│   ├── analyzer.ts    # Stage 1: Structured analysis
│   ├── deep-analyzer.ts # Stage 2: Insights generation
│   ├── writer.ts      # Stage 3: Tagline & prompt
│   └── orchestrator.ts # Pipeline coordinator
├── prompts/           # LLM prompt templates
├── streaming.ts       # SSE event service
├── brief-service.ts   # Main service (DB + pipeline)
└── config.ts          # AIConfigFactory
```

## Key Principles

1. **Dependency Injection**: All configuration via `c.env` (Hono bindings)
2. **No process.env**: Forbidden in Cloudflare Workers
3. **Fail Fast**: Explicit errors, no silent failures
4. **Convention over Configuration**: Sensible defaults

## Usage

### In API Routes

```typescript
import { BriefService, AIConfigFactory, LLMClientFactory } from "../../services/ai-brief";

// Get brief status
app.get("/api/ai/brief/status", authMiddleware, async (c) => {
  const briefService = new BriefService(c.env.DB, c.env);
  const status = await briefService.getStatus(userId, isPro);
  return c.json(status);
});

// Trigger generation
app.post("/api/ai/brief/trigger", authMiddleware, async (c) => {
  const briefService = new BriefService(c.env.DB, c.env);
  const result = await briefService.trigger(userId, pipelineInput);
  return c.json(result);
});
```

### Direct Pipeline Usage

```typescript
import { AIConfigFactory, LLMClientFactory, PipelineOrchestrator } from "../../services/ai-brief";

const config = AIConfigFactory.createConfig(c.env);
const client = LLMClientFactory.createPrimary(config);
const orchestrator = new PipelineOrchestrator(client);

const result = await orchestrator.execute({
  userData: { login: "user", commits: 1000, ... },
  scores: { codeArchitect: { score: 75, percentage: 75 }, ... },
  locale: "en"
});
```

## API Endpoints

| Endpoint | Method | Auth | Description |
|----------|--------|------|-------------|
| `/api/ai/brief/trigger` | POST | Required | Trigger brief generation |
| `/api/ai/brief/status` | GET | Required | Get current brief status |
| `/api/ai/brief/stream` | GET | Pro only | SSE streaming generation |
| `/api/ai/health` | GET | Public | Provider health check |

## Pipeline Stages

### Stage 1: Analyzer
- Extracts key metrics and highlights
- Identifies primary strength
- Generates tech profile summary

### Stage 2: DeepAnalyzer
- Creates detailed insights
- Generates developer portrait
- Defines persona and unique traits

### Stage 3: Writer
- Generates shareable tagline
- Creates movie poster image prompt
- Outputs `movie_poster_v1` format

## Database Integration

Uses existing tables from PRD-00:
- `ai_portraits`: Stores tagline, why, imagePrompt, status
- `user_quotas`: Tracks `brief_gen_last_at` for Pro user daily limit

## Provider Support

- **OpenRouter** (Primary): 300+ models, smart routing
- **AI Gateway** (Fallback): Vercel AI Gateway

## Environment Variables

```
OPENROUTER_API_KEY=sk-or-...
AI_GATEWAY_API_KEY=...
AI_BRIEF_MODEL=openai/gpt-4o-mini  # Optional
AI_BRIEF_PROVIDER=openrouter       # Optional
```

## Frontend Integration

```tsx
import { useAIBrief } from "../hooks/use-ai-brief";
import { AIBriefSection } from "../components/ai-brief";

function GitInsightsPage() {
  const aiBrief = useAIBrief();

  return (
    <AIBriefSection
      status={aiBrief.status}
      brief={aiBrief.brief}
      error={aiBrief.error}
      canRegenerate={aiBrief.canRegenerate}
      isGenerating={aiBrief.isGenerating}
      isTriggering={aiBrief.isTriggering}
      onRegenerate={handleRegenerate}
    />
  );
}
```

