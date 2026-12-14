/*
 * samples.js — starter prompts, shown on a first visit and available from the
 * "Add sample prompts" action. They are flagged `sample: true` so the UI can
 * label them, and any notes are placeholders written for the demo, not real
 * usage data. Timestamps are generated relative to "now" so the library never
 * looks years out of date.
 */
(function (root) {
  'use strict';
  const PV = (root.PV = root.PV || {});

  const SONNET = 'claude-sonnet-5-5';
  const OPUS = 'claude-opus-5-5';
  const HAIKU = 'claude-haiku-5-5';

  // [title, model, tags, rating, note|null, content]
  const SAMPLES = [
    ['Summarize an article in five bullets', 'gpt-4o', ['summarization', 'writing'], 5, 'Placeholder note: try it on a news article first.',
      'You are a skilled editor. Summarize the article below into exactly 5 concise bullet points. Each bullet is one sentence and captures a distinct key idea. Do not repeat information across bullets.\n\n<article>\n{{article}}\n</article>'],
    ['Security-focused code review', SONNET, ['code', 'security'], 5, null,
      'You are a senior application security engineer. Review the code below for security vulnerabilities only. For each issue:\n1. Name the vulnerability (for example SQL injection or XSS)\n2. Quote the specific line(s)\n3. Explain the risk\n4. Provide a corrected snippet\n\nReturn "No issues found" if the code is clean.\n\nCode:\n```\n{{code}}\n```'],
    ['Generate unit tests', 'gpt-4o-mini', ['code', 'testing'], 4, null,
      'You are a test engineer. Write comprehensive unit tests for the function below using {{framework}}. Cover:\n- the happy path\n- edge cases (empty input, null, boundary values)\n- error cases\n\nUse descriptive test names that explain what is being tested and why.\n\nFunction:\n```\n{{function_code}}\n```'],
    ['Explain code to a junior developer', SONNET, ['code', 'docs'], 4, 'Placeholder note: pairs well with the stakeholder-summary prompt.',
      'You are a patient senior developer mentoring a junior engineer. Explain the code below step by step, assuming the reader knows programming basics but is new to this codebase.\n\n- Define jargon before using it\n- Use an analogy where it helps\n- End with a one-sentence summary of what the code accomplishes\n\nCode:\n```\n{{code}}\n```'],
    ['Write a product requirements doc', 'gpt-4o', ['product', 'writing'], 3, null,
      'You are a product manager. Write a concise PRD for the feature described below with these sections:\n\n## Problem statement\n## Goals and non-goals\n## User stories (at least 3, as "As a … I want … so that …")\n## Success metrics\n## Open questions\n\nFeature description:\n"""\n{{feature_description}}\n"""'],
    ['Translate an error into plain English', 'gpt-4o-mini', ['writing', 'docs'], 5, null,
      'You are a developer-experience writer. Translate the technical error message below into plain English for a non-technical user. The explanation must:\n- be 1-3 sentences\n- avoid technical terms\n- suggest one action the user can take next\n\n<error>\n{{error_message}}\n</error>'],
    ['Refactor for readability', SONNET, ['code'], 4, null,
      'You are a software craftsperson. Refactor the code below to improve readability and maintainability without changing its external behavior. Apply these principles:\n- meaningful names\n- one responsibility per function\n- remove duplication\n- add comments only where the logic is not obvious\n\nReturn only the refactored code, then a short "What changed" list.\n\nOriginal code:\n```\n{{code}}\n```'],
    ['Socratic debate partner', OPUS, ['analysis'], 4, 'Placeholder note: works best when you answer in full sentences.',
      'You are a Socratic debate partner. I will state a position and you will challenge it with probing questions, not counter-arguments. Help me stress-test my reasoning and expose hidden assumptions.\n\nAsk one question at a time and wait for my answer before the next.\n\nMy position: "{{position}}"'],
    ['JSON to TypeScript interface', 'gpt-4o-mini', ['code', 'data'], 5, null,
      'Convert the JSON below into a TypeScript interface. Rules:\n- PascalCase interface name (derive it from context, or use "Root")\n- Mark a field optional (?) when its value is null\n- Use union types for fields that can hold several types\n- Add a JSDoc comment to each field\n\n```json\n{{json}}\n```'],
    ['Cold outreach email', 'gpt-4o', ['writing'], 3, null,
      'You are a B2B copywriter. Write a cold email for the context below. It must have:\n- a subject line under 8 words, curious but not clickbait\n- an opening that refers to something specific about the recipient\n- one clear value proposition in 2-3 sentences\n- one low-friction call to action\n- fewer than 150 words in total\n\nSender: "{{sender_info}}"\nRecipient: "{{recipient_info}}"\nGoal: "{{goal}}"'],
    ['SQL query optimiser', 'gpt-4o', ['data', 'code'], 4, null,
      'You are a database performance expert. Analyse the SQL query below and suggest optimisations. For each suggestion:\n1. Describe the issue (full table scan, N+1, missing index …)\n2. Show the optimised query or schema change\n3. Estimate the impact: low, medium or high\n\nEngine: "{{engine}}"\n\nQuery:\n```sql\n{{query}}\n```\n\nSchema (if relevant):\n```sql\n{{schema}}\n```'],
    ['Conventional commit message from a diff', HAIKU, ['devops', 'code'], 5, 'Placeholder note: add "no co-author lines" if your team does not want them.',
      'You are a disciplined engineer. Write a git commit message for the diff below following Conventional Commits:\n- format: <type>(<scope>): <subject>\n- types: feat, fix, refactor, test, docs, chore, perf\n- subject: imperative mood, at most 72 characters, no trailing period\n- body (optional): explain why, not what; wrap at 72 characters\n\n```diff\n{{diff}}\n```'],
    ['Design-system component spec', SONNET, ['design', 'docs'], 4, null,
      'You are a design-systems engineer. Write a specification for the UI component described below. Include:\n\n## Name and purpose\n## Props / API (as a table: prop, type, default, description)\n## Variants\n## Accessibility (ARIA, keyboard behaviour)\n## Usage examples\n## What not to do\n\nComponent: """{{description}}"""'],
    ['Root cause analysis (5 whys)', SONNET, ['analysis', 'devops'], 3, 'Placeholder note: always review the causal chain with the people who were there.',
      'You are a reliability engineer facilitating a blameless post-mortem. Apply the 5 Whys technique to the incident below. For each "why", state the cause and the evidence for it. After the fifth why, state:\n- the root cause\n- one corrective action\n- one preventive action\n\n<incident>\n{{incident}}\n</incident>'],
    ['Interview question generator', 'gpt-4o', ['career'], 4, null,
      'You are a senior engineering interviewer. Generate {{n}} interview questions for the role below. For each question:\n- state the question\n- list 2-3 signals of a strong answer\n- classify it as Behavioural, Technical or System design\n\nRole: "{{role}}"\nLevel: "{{level}}"\nFocus areas: "{{focus_areas}}"'],
    ['API documentation from a route handler', 'gpt-4o', ['docs', 'code'], 4, null,
      'You are a technical writer. Generate OpenAPI 3.0 documentation (YAML) for the endpoint below. Include:\n- summary and description\n- method, path, path and query params, request body with JSON Schema\n- response status codes with schemas and an example\n- error responses\n\nEndpoint code:\n```\n{{code}}\n```'],
    ['Competitive analysis matrix', 'gpt-4o', ['analysis', 'product'], 2, 'Placeholder note: verify competitor facts yourself before sharing the output.',
      'You are a strategic analyst. Build a competitive analysis matrix comparing {{our_product}} with {{competitors}}. Evaluate each on: pricing, core features, target segment, strengths, weaknesses and differentiator.\n\nReturn a markdown table, then a three-sentence strategic insight.\n\nContext: "{{context}}"'],
    ['Regex pattern generator', 'gpt-4o-mini', ['code'], 5, null,
      'You are a regex expert. Write a regular expression for the requirement below and provide:\n1. the pattern\n2. an explanation of each part\n3. three strings that match\n4. three strings that do not match\n5. known edge cases or limitations\n\nEngine: "{{language}}"\nRequirement: "{{requirement}}"'],
    ['Meeting notes to action items', 'gpt-4o-mini', ['writing', 'product'], 5, null,
      'You are an executive assistant. Extract every action item from the meeting notes below. For each, output the owner, the task, the due date ("TBD" when absent) and a priority (High, Medium or Low, inferred from context).\n\nReturn a markdown table followed by a one-paragraph "Key decisions" summary.\n\n<notes>\n{{notes}}\n</notes>'],
    ['System design interview coach', OPUS, ['career', 'analysis'], 5, 'Placeholder note: add "do not give the full solution upfront" to keep it a coaching session.',
      'You are a staff engineer coaching a candidate through a system design interview. I will name a system to design and you will:\n1. Ask 3 clarifying questions about requirements, scale and constraints, then wait for my answers\n2. Guide me iteratively through components, data flow, trade-offs and failure modes\n3. After each component I propose, give brief feedback: what is good, what is missing\n4. At the end, give an overall score from 1 to 5 and 2-3 specific improvement areas\n\nSystem to design: "{{system}}"'],
  ];

  function buildSamples(now) {
    const base = now == null ? Date.now() : now;
    const DAY = 86400000;
    return SAMPLES.map(([title, model, tags, rating, note, content], i) => {
      const created = new Date(base - (SAMPLES.length - i) * 1.5 * DAY - i * 3600000).toISOString();
      return {
        id: 'sample-' + String(i + 1).padStart(2, '0'),
        title,
        model,
        tags,
        content,
        rating,
        favorite: i === 1 || i === 11 || i === 19,
        notes: note ? [{ id: 'sample-note-' + (i + 1), text: note, createdAt: created }] : [],
        createdAt: created,
        updatedAt: created,
        lastUsedAt: null,
        uses: 0,
        versions: [],
        sample: true,
      };
    });
  }

  PV.samples = { buildSamples, COUNT: SAMPLES.length };
})(globalThis);
