# Node.js 规则优化单元测试规范

## PHASE 1: Behavior Extraction

从 PRD 和测试用例文档中提取的适合单元测试的行为：

1. **规则验证器行为**：验证 `conditions` 和 `any_of` 互斥
2. **规则验证器行为**：验证 `any_of` 必须是非空数组
3. **规则验证器行为**：验证 `any_of` 中的每个条件组符合规范
4. **规则引擎行为**：使用 `any_of` 规则时，匹配第一个命中的条件组
5. **规则引擎行为**：使用 `any_of` 规则时，得分只基于第一个命中的条件组计算
6. **规则引擎行为**：使用 `any_of` 规则时，匹配证据只返回第一个命中的条件组
7. **规则引擎行为**：纯前端项目（只有 react/react-dom）不应匹配 Node.js 规则
8. **规则引擎行为**：纯前端项目（只有 vue）不应匹配 Node.js 规则
9. **规则引擎行为**：使用 Express 的项目应匹配 Node.js 规则
10. **规则引擎行为**：使用 Fastify 的项目应匹配 Node.js 规则
11. **规则引擎行为**：使用 NestJS 的项目应匹配 Node.js 规则
12. **规则引擎行为**：使用 Koa 的项目应匹配 Node.js 规则
13. **规则引擎行为**：使用 Hono 的项目应匹配 Node.js 规则
14. **规则引擎行为**：使用 Commander 的项目应匹配 Node.js 规则
15. **规则引擎行为**：使用 Oclif 的项目应匹配 Node.js 规则
16. **规则引擎行为**：存在 server.js 的项目应匹配 Node.js 规则
17. **规则引擎行为**：存在 server.ts 的项目应匹配 Node.js 规则
18. **规则引擎行为**：存在 app.js 的项目应匹配 Node.js 规则
19. **规则引擎行为**：存在 app.ts 的项目应匹配 Node.js 规则
20. **规则引擎行为**：仅存在 index.js/ts 的项目不应匹配 Node.js 规则
21. **规则引擎行为**：多个条件组同时匹配时，只使用第一个匹配组
22. **缓存服务行为**：当 `taxonomyVersion` 不匹配时，缓存失效并返回 null
23. **缓存服务行为**：当 `taxonomyVersion` 匹配时，返回缓存的 techStackList

---

## PHASE 2: Test Specification

```json
[
  {
    "id": "B1",
    "behavior": "规则验证器应拒绝同时定义 conditions 和 any_of",
    "input": {
      "rule": {
        "id": "test_rule",
        "signal": {
          "name": "Test",
          "category": "test",
          "taxonomyVersion": "1.1.0"
        },
        "conditions": {
          "dependencies_any": ["test"]
        },
        "any_of": [
          {
            "dependencies_any": ["test"]
          }
        ]
      }
    },
    "expectedOutput": {
      "valid": false,
      "errors": ["Rule[0]: conditions and any_of cannot both be defined"]
    }
  },
  {
    "id": "B2",
    "behavior": "规则验证器应拒绝 any_of 为空数组",
    "input": {
      "rule": {
        "id": "test_rule",
        "signal": {
          "name": "Test",
          "category": "test",
          "taxonomyVersion": "1.1.0"
        },
        "any_of": []
      }
    },
    "expectedOutput": {
      "valid": false,
      "errors": ["Rule[0].any_of: Must be a non-empty array"]
    }
  },
  {
    "id": "B3",
    "behavior": "规则引擎应匹配 any_of 规则中的第一个条件组",
    "input": {
      "rule": {
        "id": "test_rule",
        "signal": {
          "name": "Test",
          "category": "test",
          "taxonomyVersion": "1.1.0"
        },
        "any_of": [
          {
            "dependencies_any": ["express"]
          },
          {
            "files_exist": ["server.js"]
          }
        ]
      },
      "context": {
        "dependencies": ["express"],
        "devDependencies": [],
        "scripts": [],
        "filePaths": ["package.json", "server.js"]
      }
    },
    "expectedOutput": {
      "matched": true,
      "matchedGroup": {
        "dependencies_any": ["express"]
      }
    }
  },
  {
    "id": "B4",
    "behavior": "规则引擎应基于第一个命中的条件组计算得分",
    "input": {
      "rule": {
        "id": "test_rule",
        "signal": {
          "name": "Test",
          "category": "test",
          "taxonomyVersion": "1.1.0"
        },
        "any_of": [
          {
            "dependencies_any": ["express"]
          },
          {
            "files_exist": ["server.js"]
          }
        ]
      },
      "matchedGroup": {
        "dependencies_any": ["express"]
      }
    },
    "expectedOutput": {
      "score": 0.3333333333333333
    }
  },
  {
    "id": "B5",
    "behavior": "规则引擎应只返回第一个命中的条件组的匹配证据",
    "input": {
      "rule": {
        "id": "test_rule",
        "signal": {
          "name": "Test",
          "category": "test",
          "taxonomyVersion": "1.1.0"
        },
        "any_of": [
          {
            "dependencies_any": ["express"]
          },
          {
            "files_exist": ["server.js"]
          }
        ]
      },
      "context": {
        "dependencies": ["express"],
        "devDependencies": [],
        "scripts": [],
        "filePaths": ["package.json", "server.js"]
      },
      "matchedGroup": {
        "dependencies_any": ["express"]
      }
    },
    "expectedOutput": {
      "matchedConditions": ["dependencies_any: express"]
    }
  },
  {
    "id": "B6",
    "behavior": "纯 React SPA 项目不应匹配 Node.js 规则",
    "input": {
      "parsedFiles": [
        {
          "fileType": "package.json",
          "repository": "user/repo",
          "dependencies": ["react", "react-dom"],
          "devDependencies": ["vite"],
          "scripts": [],
          "filePaths": ["package.json"]
        }
      ]
    },
    "expectedOutput": {
      "hasNodejs": false
    }
  },
  {
    "id": "B7",
    "behavior": "纯 Vue SPA 项目不应匹配 Node.js 规则",
    "input": {
      "parsedFiles": [
        {
          "fileType": "package.json",
          "repository": "user/repo",
          "dependencies": ["vue"],
          "devDependencies": ["vite"],
          "scripts": [],
          "filePaths": ["package.json"]
        }
      ]
    },
    "expectedOutput": {
      "hasNodejs": false
    }
  },
  {
    "id": "B8",
    "behavior": "Express 项目应匹配 Node.js 规则",
    "input": {
      "parsedFiles": [
        {
          "fileType": "package.json",
          "repository": "user/repo",
          "dependencies": ["express"],
          "devDependencies": [],
          "scripts": [],
          "filePaths": ["package.json"]
        }
      ]
    },
    "expectedOutput": {
      "hasNodejs": true,
      "matchedCondition": "dependencies_any: express"
    }
  },
  {
    "id": "B9",
    "behavior": "Fastify 项目应匹配 Node.js 规则",
    "input": {
      "parsedFiles": [
        {
          "fileType": "package.json",
          "repository": "user/repo",
          "dependencies": ["fastify"],
          "devDependencies": [],
          "scripts": [],
          "filePaths": ["package.json"]
        }
      ]
    },
    "expectedOutput": {
      "hasNodejs": true,
      "matchedCondition": "dependencies_any: fastify"
    }
  },
  {
    "id": "B10",
    "behavior": "NestJS 项目应匹配 Node.js 规则",
    "input": {
      "parsedFiles": [
        {
          "fileType": "package.json",
          "repository": "user/repo",
          "dependencies": ["@nestjs/core"],
          "devDependencies": [],
          "scripts": [],
          "filePaths": ["package.json"]
        }
      ]
    },
    "expectedOutput": {
      "hasNodejs": true,
      "matchedCondition": "dependencies_any: @nestjs/core"
    }
  },
  {
    "id": "B11",
    "behavior": "Koa 项目应匹配 Node.js 规则",
    "input": {
      "parsedFiles": [
        {
          "fileType": "package.json",
          "repository": "user/repo",
          "dependencies": ["koa"],
          "devDependencies": [],
          "scripts": [],
          "filePaths": ["package.json"]
        }
      ]
    },
    "expectedOutput": {
      "hasNodejs": true,
      "matchedCondition": "dependencies_any: koa"
    }
  },
  {
    "id": "B12",
    "behavior": "Hono 项目应匹配 Node.js 规则",
    "input": {
      "parsedFiles": [
        {
          "fileType": "package.json",
          "repository": "user/repo",
          "dependencies": ["hono"],
          "devDependencies": [],
          "scripts": [],
          "filePaths": ["package.json"]
        }
      ]
    },
    "expectedOutput": {
      "hasNodejs": true,
      "matchedCondition": "dependencies_any: hono"
    }
  },
  {
    "id": "B13",
    "behavior": "Commander 项目应匹配 Node.js 规则",
    "input": {
      "parsedFiles": [
        {
          "fileType": "package.json",
          "repository": "user/repo",
          "dependencies": ["commander"],
          "devDependencies": [],
          "scripts": [],
          "filePaths": ["package.json"]
        }
      ]
    },
    "expectedOutput": {
      "hasNodejs": true,
      "matchedCondition": "dependencies_any: commander"
    }
  },
  {
    "id": "B14",
    "behavior": "Oclif 项目应匹配 Node.js 规则",
    "input": {
      "parsedFiles": [
        {
          "fileType": "package.json",
          "repository": "user/repo",
          "dependencies": ["oclif"],
          "devDependencies": [],
          "scripts": [],
          "filePaths": ["package.json"]
        }
      ]
    },
    "expectedOutput": {
      "hasNodejs": true,
      "matchedCondition": "dependencies_any: oclif"
    }
  },
  {
    "id": "B15",
    "behavior": "存在 server.js 的项目应匹配 Node.js 规则",
    "input": {
      "parsedFiles": [
        {
          "fileType": "package.json",
          "repository": "user/repo",
          "dependencies": [],
          "devDependencies": [],
          "scripts": [],
          "filePaths": ["package.json", "server.js"]
        }
      ]
    },
    "expectedOutput": {
      "hasNodejs": true,
      "matchedCondition": "files_exist: server.js"
    }
  },
  {
    "id": "B16",
    "behavior": "存在 server.ts 的项目应匹配 Node.js 规则",
    "input": {
      "parsedFiles": [
        {
          "fileType": "package.json",
          "repository": "user/repo",
          "dependencies": [],
          "devDependencies": [],
          "scripts": [],
          "filePaths": ["package.json", "server.ts"]
        }
      ]
    },
    "expectedOutput": {
      "hasNodejs": true,
      "matchedCondition": "files_exist: server.ts"
    }
  },
  {
    "id": "B17",
    "behavior": "存在 app.js 的项目应匹配 Node.js 规则",
    "input": {
      "parsedFiles": [
        {
          "fileType": "package.json",
          "repository": "user/repo",
          "dependencies": [],
          "devDependencies": [],
          "scripts": [],
          "filePaths": ["package.json", "app.js"]
        }
      ]
    },
    "expectedOutput": {
      "hasNodejs": true,
      "matchedCondition": "files_exist: app.js"
    }
  },
  {
    "id": "B18",
    "behavior": "存在 app.ts 的项目应匹配 Node.js 规则",
    "input": {
      "parsedFiles": [
        {
          "fileType": "package.json",
          "repository": "user/repo",
          "dependencies": [],
          "devDependencies": [],
          "scripts": [],
          "filePaths": ["package.json", "app.ts"]
        }
      ]
    },
    "expectedOutput": {
      "hasNodejs": true,
      "matchedCondition": "files_exist: app.ts"
    }
  },
  {
    "id": "B19",
    "behavior": "仅存在 index.js 的项目不应匹配 Node.js 规则",
    "input": {
      "parsedFiles": [
        {
          "fileType": "package.json",
          "repository": "user/repo",
          "dependencies": [],
          "devDependencies": [],
          "scripts": [],
          "filePaths": ["package.json", "index.js"]
        }
      ]
    },
    "expectedOutput": {
      "hasNodejs": false
    }
  },
  {
    "id": "B20",
    "behavior": "多个条件组同时匹配时，只使用第一个匹配组",
    "input": {
      "parsedFiles": [
        {
          "fileType": "package.json",
          "repository": "user/repo",
          "dependencies": ["express"],
          "devDependencies": [],
          "scripts": [],
          "filePaths": ["package.json", "server.js"]
        }
      ]
    },
    "expectedOutput": {
      "hasNodejs": true,
      "matchedCondition": "dependencies_any: express"
    }
  },
  {
    "id": "B21",
    "behavior": "缓存服务应在 taxonomyVersion 不匹配时失效缓存",
    "input": {
      "userId": "user123",
      "extendedDataVersion": "v1",
      "analysisVersion": "2.0.0",
      "taxonomyVersion": "1.1.0",
      "cachedData": {
        "techStackList": ["React", "Node.js"],
        "extendedDataVersion": "v1",
        "analysisVersion": "2.0.0",
        "taxonomyVersion": "1.0.0",
        "expiresAt": Date.now() + 86400000
      }
    },
    "expectedOutput": {
      "result": null,
      "invalidateCalled": true
    }
  },
  {
    "id": "B22",
    "behavior": "缓存服务应在 taxonomyVersion 匹配时返回缓存",
    "input": {
      "userId": "user123",
      "extendedDataVersion": "v1",
      "analysisVersion": "2.0.0",
      "taxonomyVersion": "1.1.0",
      "cachedData": {
        "techStackList": ["React", "Node.js"],
        "extendedDataVersion": "v1",
        "analysisVersion": "2.0.0",
        "taxonomyVersion": "1.1.0",
        "expiresAt": Date.now() + 86400000
      }
    },
    "expectedOutput": {
      "result": ["React", "Node.js"],
      "invalidateCalled": false
    }
  }
]
```

