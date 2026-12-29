// Parse the actual screens with Vite's Rolldown parser. A static check catches
// obvious regressions. Interaction tests still need to exercise each workflow.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import { parseSync, Visitor } from 'rolldown/utils';
import { stubs } from '../apps/web/src/stubs/index.ts';

// The composer (#/), planner (#/agent) and MCP tool are functional destinations.
const skipped = [
  /^#\/(?:about|agencies|ai-glossary|alternatives|blog|careers|chatgpt-app|contact-us|customer-stories|en-in|enterprise|events|faq|geniverse|learning-and-development|localization|marketing|models|moderation-policy|privacy|security|terms|text-to-speech|trust-and-safety|use-cases)(?:[/?#]|$)/i,
  /^#\/(?:platform\/(?:enterprise|identity-vault|pricing|research)|apps\/ai-speech-cleanup|avatars\/ai-(?:human-generator|photo-avatar|video-avatar)|translate\/(?:youtube-video-translator|[a-z]+-to-[a-z]+))(?:[/?#]|$)/i,
  /^#\/integrations\/[a-z]/i,
];
const placeholder = /\b(?:coming soon|not implemented|under construction|placeholder (?:text|result)|lorem ipsum|sample result goes here)\b/i;
const empty = node => !node || node.name === 'undefined' || node.type === 'Literal' ||
  (/^(?:ArrowFunctionExpression|FunctionExpression)$/.test(node.type) &&
    (node.body.body?.length === 0 || node.body.type === 'Literal' || node.body.name === 'undefined'));

function inspect(file, source) {
  const { program, errors } = parseSync(file, source);
  const problems = errors.map(error => file + ' ' + error.message);
  const report = (node, reason) => problems.push(file + ':' + source.slice(0, node.start).split('\n').length + ' ' + reason);
  function checkText(node, value) {
    if (typeof value !== 'string') return;
    if (skipped.some(rule => rule.test(value.trim()))) report(node, 'skipped route ' + value);
    if (placeholder.test(value)) report(node, 'placeholder copy');
  }
  let forms = 0;
  new Visitor({
    Literal(node) { checkText(node, node.value); },
    JSXText(node) { checkText(node, node.value); },
    TemplateLiteral(node) { checkText(node, node.quasis[0].value.cooked); },
    JSXElement(node) { if (node.openingElement.name.name === 'form') forms++; },
    'JSXElement:exit'(node) { if (node.openingElement.name.name === 'form') forms--; },
    JSXOpeningElement(node) {
      const tag = node.name.name;
      const props = new Map(node.attributes.filter(a => a.type === 'JSXAttribute')
        .map(a => [a.name.name, a.value?.expression ?? a.value]));
      const spread = node.attributes.some(a => a.type === 'JSXSpreadAttribute');
      const attr = name => props.get(name)?.value;
      const href = attr('href');
      if ((tag === 'a' && !spread && !props.has('href') && !props.has('onClick')) ||
          (typeof href === 'string' && /^(?:#?|javascript:.*)$/i.test(href.trim()))) report(node, 'empty link');
      if (attr('stub') || attr('data-stub')) report(node, 'stub control');
      if (props.has('onClick') && empty(props.get('onClick'))) report(node, 'empty action');
      if (!['button', 'Button'].includes(tag) && attr('role') !== 'button') return;
      const submit = forms && (!props.has('type') || ['submit', 'reset'].includes(attr('type')));
      const actions = ['onClick', 'onPointerDown', 'onMouseDown', 'onKeyDown', 'popoverTarget', 'form', 'formAction', 'commandFor', 'href',
        'data-restart' /* bound in interactive/control.js, as in stubs.mjs */];
      if (!spread && !submit && !actions.some(key => props.has(key))) report(node, 'button without action');
    },
    CallExpression(node) {
      const name = node.callee.name ?? node.callee.property?.name;
      const arg = node.arguments[0];
      if (!arg || !name) return;
      const code = source.slice(arg.start, arg.end);
      if (/^(setTimeout|setInterval)$/.test(name) && /\bset(?:Progress|Percent|Done|Result|Success)\s*\(/.test(code))
        report(node, 'timer invents progress or results');
      if (/^set(?:Progress|Percent|Result|Output)$/.test(name) && /\bMath\.random\b/.test(code))
        report(node, 'random progress or result');
      if (/^set(?:Result|Output)$/.test(name) && /^(?:fake|mock|demo|sample)(?:Result|Output|Video|Audio|Image)?\b/i.test(code))
        report(node, 'canned result');
    },
  }).visit(program);
  return problems;
}

test('screens have working controls, real destinations and no simulated results', () => {
  assert.deepEqual(Object.keys(stubs), []);
  const root = 'apps/web/src/';
  const files = readdirSync(root, { recursive: true }).filter(path =>
    /^(?:pages|modules|editor|shell)\/.*\.[jt]sx?$/.test(path) && !/(?:\/test\/|\.(?:test|spec)\.)/.test(path));
  assert(files.length);
  const problems = files.flatMap(path => inspect(root + path, readFileSync(root + path, 'utf8')));
  assert.deepEqual(problems, []);
});

test('checks cover literals, menu destinations, multiline JSX, event handlers and timers', () => {
  const scan = code => inspect('fixture.tsx', code);
  for (const problem of [
    '<button\n type="button">Download</button>', '<Button onClick={() => {}}>Save</Button>',
    '<a href="#">Try</a>', '<a href="#/platform/pricing?next=1">Plans</a>', 'const path = "#/blog/article"',
    '<span>Coming soon</span>', '<button data-stub="unfinished" onClick={show} />',
    'setInterval(() => setProgress(n => n + 1), 200)', 'setResult(sampleVideo)', 'setPercent(Math.random())',
  ]) assert.equal(scan(problem).length, 1, problem);
  assert.deepEqual(scan(`<><form onSubmit={save}><button>Go</button></form><button popoverTarget="menu" />
    <button onClick={render}>Render</button><a href="#/platform/mcp">MCP</a><a href="#/agent">Planner</a></>`), []);
});
