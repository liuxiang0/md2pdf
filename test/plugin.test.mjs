/**
 * DSH 插件入口的离线单测：不启动 DSH，直接模拟 cordis 的 ctx，
 * 验证插件导出契约（name / inject / apply）与工具 md2pdf_convert 的行为。
 *
 * 运行： node test/plugin.test.mjs
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'test_out', 'plugin');

const mod = await import(path.join(ROOT, 'lib', 'dsh-plugin.mjs'));

let passed = 0;
let failed = 0;
function check(label, fn) {
  try {
    fn();
    passed += 1;
    console.log(`  \x1b[32m✔\x1b[0m ${label}`);
  } catch (error) {
    failed += 1;
    console.log(`  \x1b[31m✘\x1b[0m ${label}\n      ${error.message}`);
  }
}
async function checkAsync(label, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`  \x1b[32m✔\x1b[0m ${label}`);
  } catch (error) {
    failed += 1;
    console.log(`  \x1b[31m✘\x1b[0m ${label}\n      ${error.message}`);
  }
}

check('导出 name = md2pdf-cn', () => assert.equal(mod.name, 'md2pdf-cn'));
check('导出 inject 含 tools', () => assert.deepEqual(mod.inject, ['tools']));
check('导出 apply 函数', () => assert.equal(typeof mod.apply, 'function'));

let registered = null;
const ctx = {
  tools: {
    register(def) {
      registered = def;
      return () => {};
    },
  },
};

mod.apply(ctx, {});
check('apply 注册了工具 md2pdf_convert', () => assert.equal(registered && registered.name, 'md2pdf_convert'));
check('工具参数必填 input', () => assert.deepEqual(registered.parameters.required, ['input']));
check('工具参数含 page_size 枚举', () => {
  const size = registered.parameters.properties.page_size;
  assert.ok(size && Array.isArray(size.enum) && size.enum.includes('A4'));
});

const exec = { agent: { session: { header: { cwd: ROOT } } } };

await checkAsync('转换 test/fixtures/sample.md 成功', async () => {
  fs.rmSync(OUT, { recursive: true, force: true });
  const text = await registered.execute(
    { input: 'test/fixtures/sample.md', output: 'test_out/plugin/sample.pdf' },
    exec,
  );
  assert.match(text, /已生成 PDF：/);
  assert.match(text, /页数：[1-9]\d*/);
  assert.ok(fs.existsSync(path.join(OUT, 'sample.pdf')), 'PDF 未生成');
});

await checkAsync('显式 title / 无页眉页脚 / A3 参数可用', async () => {
  const text = await registered.execute(
    {
      input: 'test/fixtures/sample.md',
      output: 'test_out/plugin/sample_a3.pdf',
      title: '插件转换测试',
      no_header: true,
      no_footer: true,
      page_size: 'A3',
    },
    exec,
  );
  assert.match(text, /已生成 PDF：/);
  assert.ok(text.includes('sample_a3.pdf'));
});

await checkAsync('输入不存在时报错', async () => {
  await assert.rejects(
    () => registered.execute({ input: 'test/fixtures/does-not-exist.md' }, exec),
    /输入文件不存在/,
  );
});

await checkAsync('未注册 input 时报错', async () => {
  await assert.rejects(() => registered.execute({}, exec), /input/);
});

await checkAsync('非法 page_size 报错', async () => {
  await assert.rejects(
    () => registered.execute({ input: 'test/fixtures/sample.md', page_size: 'B5' }, exec),
    /page_size/,
  );
});

console.log(`\n结果：\x1b[32m${passed} 通过\x1b[0m，${failed ? '\x1b[31m' + failed + ' 失败\x1b[0m' : '0 失败'}`);
process.exit(failed ? 1 : 0);
