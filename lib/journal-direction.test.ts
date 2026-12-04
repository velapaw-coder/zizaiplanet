import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import path from "node:path";
import test from "node:test";

const root = path.resolve(import.meta.dirname, "..");
const migrationPath = path.join(root, "migrations/0021_journal_direction.sql");
const seedPath = path.join(root, "seed/journal-direction-10.sql");
const review = readFileSync(path.join(root, "lib/direction-review-source.md"), "utf8");

const CLASSICS = ["道德经", "庄子", "周易", "论语", "大学", "中庸", "孙子兵法", "孟子", "传习录", "礼记"];

const ORDER = [
  ["art_ding_plain", "direction-ten-near-leads-far", "道德经 · 定向｜看起来近的那条，常常把人带得更远", "2026-12-04T17:20:00", "定向 / 道德经", "定向,道德经,近路,大道", "direction-ten-daodejing", "近处这一杯在用，花的匣子先不必打开。"],
  ["art_ding_choose", "direction-ten-not-every-road", "庄子 · 定向｜路可以很多，不必每条都去走一遍", "2026-12-04T17:10:00", "定向 / 庄子", "定向,庄子,取舍,有涯", "direction-ten-zhuangzi", "先收起几条，才走得动一条。"],
  ["art_ding_nurture", "direction-ten-nurture-quietly", "周易 · 定向｜方向可以先养着，不必赶着亮给人看", "2026-12-04T17:00:00", "定向 / 周易", "定向,周易,藏器,待时", "direction-ten-yijing", "还没到用的时候，先不必拿出来。"],
  ["art_ding_stand", "direction-ten-what-stands", "论语 · 定向｜位子还没来，先问自己拿什么立得住", "2026-12-04T16:50:00", "定向 / 论语", "定向,论语,立身,职位", "direction-ten-analects", "位子可以空着，底下要先稳。"],
  ["art_ding_root", "direction-ten-root-before-tip", "大学 · 定向｜先分清哪一件是本，哪一件只是末", "2026-12-04T16:40:00", "定向 / 大学", "定向,大学,本末,先后", "direction-ten-daxue", "末可以后放，本要先在。"],
  ["art_ding_here", "direction-ten-this-path-first", "中庸 · 定向｜总想去过别处的日子，脚下这条会先荒", "2026-12-04T16:30:00", "定向 / 中庸", "定向,中庸,素位,当下", "direction-ten-zhongyong", "别处可以亮，先走好眼下这一步。"],
  ["art_ding_forgo", "direction-ten-learn-not-to-go", "孙子兵法 · 定向｜有些路明明能走，也要先学会不走", "2026-12-04T16:20:00", "定向 / 孙子兵法", "定向,孙子兵法,取舍,不由", "direction-ten-sunzi", "这一把先不打开。"],
  ["art_ding_walk", "direction-ten-keep-the-path-open", "孟子 · 定向｜方向停久了，杂草会先把它封上", "2026-12-04T16:10:00", "定向 / 孟子", "定向,孟子,践行,茅塞", "direction-ten-mencius", "停久了，杂草会先来。"],
  ["art_ding_inner", "direction-ten-ask-your-own", "传习录 · 定向｜方向要先问自己那一格，不必先看外面响不响", "2026-12-04T16:00:00", "定向 / 传习录", "定向,传习录,良知,准则", "direction-ten-chuanxilu", "外面可以亮，尺在自己这边。"],
  ["art_ding_discern", "direction-ten-discern-first", "礼记 · 定向｜还没辨清自己要什么，先别急着对人讲", "2026-12-04T15:50:00", "定向 / 礼记", "定向,礼记,辨志,学记", "direction-ten-liji", "还没看清楚，先不必盖印。"],
] as const;

function sqlStrings(sql: string) {
  const values: string[] = [];
  let i = 0;
  while (i < sql.length) {
    if (sql[i] !== "'") {
      i += 1;
      continue;
    }
    let j = i + 1;
    let out = "";
    while (j < sql.length) {
      if (sql[j] === "'" && sql[j + 1] === "'") {
        out += "'";
        j += 2;
        continue;
      }
      if (sql[j] === "'") break;
      out += sql[j];
      j += 1;
    }
    assert.notEqual(j, sql.length, "unterminated SQL string");
    values.push(out);
    i = j + 1;
  }
  return values;
}

function webpSize(buf: Buffer) {
  assert.equal(buf.subarray(0, 4).toString(), "RIFF");
  assert.equal(buf.subarray(8, 12).toString(), "WEBP");
  let offset = 12;
  while (offset + 8 <= buf.length) {
    const tag = buf.subarray(offset, offset + 4).toString();
    const size = buf.readUInt32LE(offset + 4);
    const payload = buf.subarray(offset + 8, offset + 8 + size);
    if (tag === "VP8X" && payload.length >= 10) {
      return { width: 1 + payload.readUIntLE(4, 3), height: 1 + payload.readUIntLE(7, 3) };
    }
    if (tag === "VP8 ") {
      const mark = payload.indexOf(Buffer.from([0x9d, 0x01, 0x2a]));
      assert.ok(mark >= 0);
      return {
        width: payload.readUInt16LE(mark + 3) & 0x3fff,
        height: payload.readUInt16LE(mark + 5) & 0x3fff,
      };
    }
    offset += 8 + size + (size % 2);
  }
  throw new Error("webp size not found");
}

function approvedParagraphs(markdown: string) {
  return markdown
    .split(/\n## /)
    .filter((part) => new RegExp(`^\\d+ (${CLASSICS.join("|")}) · 定向`).test(part))
    .map((part) =>
      part
        .split(/\n\s*\n/)
        .map((chunk) => chunk.trim())
        .filter((chunk) => chunk && chunk !== "---")
        .slice(1),
    );
}

function articleImage(block: string) {
  const collapsed = block.replace(/\s+/g, " ").trim();
  const match = /^!\[(.*?)\]\((\/[^)\s]+)\)\s*$/.exec(collapsed);
  return match ? { alt: match[1], src: match[2] } : null;
}

test("direction migration and seed insert only the ten approved essays", () => {
  const sql = readFileSync(migrationPath, "utf8");
  const seedSql = readFileSync(seedPath, "utf8");
  for (const text of [sql, seedSql]) {
    assert.equal((text.match(/INSERT OR IGNORE INTO articles/g) || []).length, 1);
    assert.doesNotMatch(text, /\b(DELETE|UPDATE|DROP|ALTER)\b/);
    assert.doesNotMatch(text, /INSERT OR REPLACE/);
    assert.doesNotMatch(text, /(^|\n)---(\n|$)/);
    assert.ok(!text.includes("art_nat_direction"));
    assert.ok(!text.includes("direction-where-to-return"));
    assert.ok(!text.includes("direction-you-walk-again"));
  }
  assert.equal(
    seedSql.slice(seedSql.indexOf("INSERT OR IGNORE INTO articles")),
    sql.slice(sql.indexOf("INSERT OR IGNORE INTO articles")),
  );

  const older = new Set<string>();
  for (const file of readdirSync(path.join(root, "migrations"))) {
    if (!file.endsWith(".sql") || file >= "0021_") continue;
    const text = readFileSync(path.join(root, "migrations", file), "utf8");
    for (const value of sqlStrings(text)) {
      if (/^[a-z0-9-]{2,48}$/.test(value)) older.add(value);
    }
  }

  const values = sqlStrings(sql);
  assert.equal(values.length, 90);
  const approved = approvedParagraphs(review);
  assert.equal(approved.length, 10);

  for (let n = 0; n < 10; n += 1) {
    const [id, slug, title, summary, topic, tags, cover, body, published] = values.slice(n * 9, n * 9 + 9);
    const expected = ORDER[n];
    assert.equal(id, expected[0]);
    assert.equal(slug, expected[1]);
    assert.equal(title, expected[2]);
    assert.equal(published, expected[3]);
    assert.equal(topic, expected[4]);
    assert.equal(tags, expected[5]);
    assert.equal(cover, `/images/journal/${expected[6]}-cover.webp`);
    assert.ok(!older.has(id) && !older.has(slug), `${id}/${slug} must be new`);
    for (const file of readdirSync(path.join(root, "migrations"))) {
      if (!file.endsWith(".sql") || file >= "0021_") continue;
      const text = readFileSync(path.join(root, "migrations", file), "utf8");
      assert.ok(!text.includes(id) && !text.includes(slug), `${id}/${slug} appears in ${file}`);
    }

    assert.match(published, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/);
    if (n > 0) {
      const gap = Date.parse(ORDER[n - 1][3]) - Date.parse(published);
      assert.equal(gap, 10 * 60 * 1000);
    }

    assert.doesNotMatch(body, /这一周可以做的一件小事/);
    assert.equal(body.split("\n").some((line) => line.trim() === "---"), false);

    const paragraphs = approved[n];
    assert.equal(paragraphs.length, 4);
    assert.equal(summary, paragraphs[0].slice(0, paragraphs[0].indexOf("。") + 1));

    const blocks = body.split(/\n\n+/).map((block) => block.trim()).filter(Boolean);
    const expectedAlt = `${expected[7]}AI生成的生活场景。`;
    assert.ok(!expectedAlt.includes("。。"));
    assert.deepEqual(blocks.map(articleImage).filter(Boolean), [
      { alt: expectedAlt, src: `/images/journal/${expected[6]}-inline.webp` },
    ]);
    const imageIndex = blocks.findIndex((block) => articleImage(block));
    assert.equal(imageIndex, 2);
    const prose = blocks.filter((block) => !articleImage(block));
    assert.deepEqual(prose, paragraphs);
    assert.match(blocks[imageIndex], /AI生成的生活场景/);
    assert.doesNotMatch(blocks[imageIndex], /实拍|公有领域|古画/);

    for (const rel of [cover, `/images/journal/${expected[6]}-inline.webp`]) {
      const size = webpSize(readFileSync(path.join(root, "public", rel)));
      assert.equal(size.width, 1280, rel);
      assert.equal(size.height, 720, rel);
    }
  }

  assert.equal(ORDER[0][3], "2026-12-04T17:20:00");
  assert.equal(ORDER[9][3], "2026-12-04T15:50:00");

  const daxueBody = values[4 * 9 + 7];
  assert.equal(values[4 * 9 + 2], "大学 · 定向｜先分清哪一件是本，哪一件只是末");
  assert.ok(daxueBody.includes("物有本末，事有终始。知所先后，则近道矣"));
  assert.ok(!daxueBody.includes("知止"));
  assert.ok(!values[4 * 9 + 1].includes("知止"));

  const daodejingBody = values[0 * 9 + 7];
  assert.ok(daodejingBody.includes("而民好径"));
  assert.ok(!daodejingBody.includes("而人好径"));

  const chuanxiluBody = values[8 * 9 + 7];
  assert.ok(chuanxiluBody.includes("尔自家底准则"));
  assert.ok(!chuanxiluBody.includes("尔自家的准则"));
});

test("direction series leaves the existing nature direction essay and its images untouched", () => {
  const oldTitle = "大学 · 定向｜方向不在远方，在你愿意反复回到的地方";
  assert.match(readFileSync(path.join(root, "migrations/0013_journal_nature.sql"), "utf8"), new RegExp(oldTitle));
  assert.match(readFileSync(path.join(root, "seed/journal-nature-10.sql"), "utf8"), new RegExp(oldTitle));
  for (const rel of [
    "/images/journal/direction-where-to-return-cover.webp",
    "/images/journal/direction-where-to-return-inline.webp",
    "/images/journal/direction-you-walk-again-cover.webp",
    "/images/journal/direction-you-walk-again-inline.webp",
  ]) {
    assert.ok(existsSync(path.join(root, "public", rel)), rel);
  }
  const newImages = new Set(
    ORDER.flatMap((row) => [`${row[6]}-cover.webp`, `${row[6]}-inline.webp`]),
  );
  assert.equal(newImages.size, 20);
  assert.ok(!newImages.has("direction-where-to-return-cover.webp"));
  assert.ok(!newImages.has("direction-where-to-return-inline.webp"));
});
