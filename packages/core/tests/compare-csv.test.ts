import { describe, expect, it } from "vitest";
import { CompareView, compareTables, normalizer, suggestKeys, type CompareOptions } from "../src/compare-csv";
import { readCsv, writeCsv } from "../src/csv-table";

const compare = (before: string, after: string, options: Partial<CompareOptions> = {}) => compareTables(readCsv(before, { header: true }), readCsv(after, { header: true }), { keys: ["id"], ...options });
/** "changed 1>2 name,city": the type, the rows, and the columns. */
const list = (result: ReturnType<typeof compare>) => result.changes.map((c) => `${c.type} ${c.before}>${c.after}${c.cells.length ? ` ${c.cells.join(",")}` : ""}`);

const OLD = "id,name,city\n1,Ada,London\n2,Linus,Portland\n3,Grace,New York";

describe("compareTables", () => {
  it("finds nothing when only the order of rows and columns is different", () => {
    const result = compare(OLD, "city,id,name\nNew York,3,Grace\nLondon,1,Ada\nPortland,2,Linus");
    expect(result.changes).toEqual([]);
    expect(result.same).toBe(3);
    expect(result.shared).toEqual(["city", "id", "name"]);
  });

  it("finds added, removed and changed rows, with the cells that changed", () => {
    const result = compare(OLD, "id,name,city\n1,Ada,Paris\n3,Grace,New York\n4,Alan,London");
    expect(list(result)).toEqual(["changed 0>0 city", "removed 1>-1", "added -1>2"]);
    expect(result.counts).toEqual({ added: 1, removed: 1, changed: 1, moved: 0, repeated: 0 });
    expect(result.same).toBe(1);
  });

  it("does not call a row changed because of a new column", () => {
    const result = compare(OLD, "id,name,country,city\n1,Ada,UK,London\n2,Linus,US,Portland\n3,Grace,US,New York");
    expect(result.changes).toEqual([]);
    expect(result).toMatchObject({ onlyAfter: ["country"], onlyBefore: [] });
  });

  it("reports repeated keys and does not guess which rows belong together", () => {
    const result = compare("id,v\n1,a\n1,b\n2,c\n5,x\n5,y", "id,v\n1,b\n1,z\n2,c\n2,d");
    expect(result.repeatedKeys).toEqual([{ key: ["1"], before: 2, after: 2 }, { key: ["2"], before: 1, after: 2 }, { key: ["5"], before: 2, after: 0 }]);
    // Row "1,b" and row "2,c" are in both files, so they are the same. The others are only shown.
    expect(list(result)).toEqual(["repeated 0>-1", "repeated -1>1", "repeated 3>-1", "repeated 4>-1", "repeated -1>3"]);
    expect(result.same).toBe(2);
  });

  it("compares files with different separators, and quotes with line breaks", () => {
    const before = readCsv('id;note\r\n1;"two\r\nlines"\r\n2;"a;b"', { header: true });
    const after = readCsv('id,note\n1,"two\r\nlines"\n2,"a,b"', { header: true });
    expect(before.separator + after.separator).toBe(";,");
    expect(compareTables(before, after, { keys: ["id"] }).changes).toEqual([{ type: "changed", before: 1, after: 1, cells: ["note"] }]);
  });

  it("uses several columns as the key", () => {
    const result = compare("a,b,v\n1,1,x\n1,2,y", "a,b,v\n1,2,y\n1,1,z", { keys: ["a", "b"] });
    expect(list(result)).toEqual(["changed 0>1 v"]);
  });

  it("does not mix up keys that only look the same when joined", () => {
    expect(compare("a,b,v\nx y,z,1", "a,b,v\nx,y z,1", { keys: ["a", "b"] }).counts).toMatchObject({ added: 1, removed: 1 });
  });

  it("takes the whole row as the key when no column is chosen, and counts equal rows", () => {
    const result = compare("a,b\n1,x\n1,x\n2,y", "a,b\n1,x\n2,y\n3,z", { keys: [] });
    expect(list(result)).toEqual(["removed 1>-1", "added -1>2"]);
    expect(result).toMatchObject({ same: 2, repeatedKeys: [] });
  });

  it("treats values as equal when an option says so, in keys too", () => {
    const before = "id,name,n\n01,Ada  Lovelace ,1.0";
    const after = "id,name,n\n1,ada lovelace,+1";
    expect(compare(before, after).counts).toMatchObject({ added: 1, removed: 1 });
    expect(compare(before, after, { sameNumbers: true }).changes[0]!.cells).toEqual(["name"]);
    expect(compare(before, after, { sameNumbers: true, ignoreCase: true, ignoreSpaces: true }).changes).toEqual([]);
    expect(compare(OLD, OLD.replace("Ada", "Eve"), { ignore: ["name"] }).changes).toEqual([]);
  });

  it("reports rows in another order only when asked, and as few as possible", () => {
    const after = "id,name,city\n3,Grace,New York\n1,Ada,London\n2,Linus,Portland";
    expect(compare(OLD, after).changes).toEqual([]);
    expect(list(compare(OLD, after, { order: true }))).toEqual(["moved 2>0"]);
  });

  it("puts a removed row where it was", () => {
    expect(list(compare("id\n1\n2\n3\n4\n5", "id\n1\n4\n9\n5"))).toEqual(["removed 1>-1", "removed 2>-1", "added -1>2"]);
  });

  it("treats a missing field as empty", () => {
    expect(compare("id,v,w\n1,a", "id,v,w\n1,a,").changes).toEqual([]);
  });

  it("says why it cannot compare", () => {
    expect(() => compare("a\n1", "b\n1", { keys: [] })).toThrow(/no column in common/);
    expect(() => compare("id,x\n1,2", "id,y\n1,2", { keys: ["x"] })).toThrow(/"x" is not in both files/);
  });

  it("agrees with a slow and simple comparison for random tables", () => {
    let seed = 3;
    const pick = (n: number) => (seed = (Math.imul(seed, 1_664_525) + 1_013_904_223) >>> 0) % n;
    for (let round = 0; round < 800; round++) {
      const make = () => `id,v,w\n${Array.from({ length: pick(7) }, () => `${pick(5)},${pick(3)},${pick(2)}`).join("\n")}`;
      const [a, b] = [make(), make()];
      const [x, y] = [readCsv(a, { header: true }), readCsv(b, { header: true })];
      const result = compareTables(x, y, { keys: ["id"] });
      const count = (type: string) => result.counts[type as "added"];
      const rowsWith = (t: typeof x, id: string) => t.rows.filter((r) => r[0] === id);
      let added = 0, removed = 0, changed = 0, repeated = 0, same = 0;
      for (const id of ["0", "1", "2", "3", "4"]) {
        const [p, q] = [rowsWith(x, id).map(String), rowsWith(y, id).map(String)];
        if (p.length > 1 || q.length > 1) {
          for (const row of [...p]) if (q.includes(row)) { q.splice(q.indexOf(row), 1); p.splice(p.indexOf(row), 1); same++; }
          repeated += p.length + q.length;
        } else if (!p.length) added += q.length;
        else if (!q.length) removed += p.length;
        else if (p[0] === q[0]) same++;
        else changed++;
      }
      expect({ added: count("added"), removed: count("removed"), changed: count("changed"), repeated: count("repeated"), same: result.same }, `${a}\n--\n${b}`).toEqual({ added, removed, changed, repeated, same });
      const befores = result.changes.filter((c) => c.before >= 0).map((c) => c.before);
      expect(new Set(befores).size).toBe(befores.length);
      expect(result.changes.filter((c) => c.after >= 0).map((c) => c.after)).toEqual(result.changes.filter((c) => c.after >= 0).map((c) => c.after).sort((m, n) => m - n));
    }
  });

  it("compares 100,000 rows, and 20,000 rows with one key, without getting stuck", () => {
    const make = (n: number, step: number) => `id,a,b,c\n${Array.from({ length: n }, (_, i) => `${i},name ${i},${i % 7},${i % 1000 === step ? "x" : "y"}`).join("\n")}`;
    const start = performance.now();
    expect(compare(make(100_000, 1), make(100_000, 2), { order: true }).counts.changed).toBe(200);
    expect(compare(`id,v\n${"1,x\n".repeat(20_000)}`, `id,v\n${"1,y\n".repeat(20_000)}`).counts.repeated).toBe(40_000);
    expect(compare(make(200_000, 1), "id,a,b,c\n").counts.removed).toBe(200_000);
    expect(performance.now() - start).toBeLessThan(12_000);
  });
});

describe("CompareView", () => {
  const before = readCsv("id,name,old\n01,Ada,x\n02,Linus,y", { header: true });
  const after = readCsv("name,id,new\nAda L.,01,p\nAlan,03,q", { header: true });
  const view = new CompareView(before, after, compareTables(before, after, { keys: ["id"] }), ["id"]);

  it("lists the key first, then the columns of the new file, then the ones that are gone", () => {
    expect(view.columns).toEqual([
      { name: "id", where: "both", isKey: true, changes: 0 },
      { name: "name", where: "both", isKey: false, changes: 1 },
      { name: "new", where: "after", isKey: false, changes: 0 },
      { name: "old", where: "before", isKey: false, changes: 0 },
    ]);
  });
  it("shows old and new values with the lines in both files", () => {
    expect(view.rows("changed", 0, 10, [0, 1, 2, 3])).toEqual([{ type: "changed", lineBefore: 2, lineAfter: 2, cells: [{ text: "01" }, { text: "Ada L.", before: "Ada" }, { text: "p" }, { text: "x" }] }]);
    expect(view.rows("all", 0, 10, [0]).map((r) => [r.type, r.lineBefore, r.lineAfter, r.cells[0]!.text])).toEqual([["changed", 2, 2, "01"], ["removed", 3, null, "02"], ["added", null, 3, "03"]]);
    expect(view.rows("all", 1, 2, []).length).toBe(1);
  });
  it("writes a file that keeps leading zeros", () => {
    expect(writeCsv(view.file("all"), ",")).toBe(
      "Change,Line in old file,Line in new file,id,name,name (old),new,old\r\nchanged,2,2,01,Ada L.,Ada,p,x\r\nremoved,3,,02,Linus,,,y\r\nadded,,3,03,Alan,,q,\r\n",
    );
    expect([...view.file("added")].length).toBe(2);
  });
});

describe("suggestKeys", () => {
  it("suggests a column with a value of its own in every row, and one that the files share first", () => {
    const before = readCsv("price,id,city\n1.5,a7,x\n2.5,a8,x\n3.5,a9,y", { header: true });
    const after = readCsv("price,id,city\n9.5,a8,x\n8.5,a9,x\n7.5,a7,z", { header: true });
    expect(suggestKeys(before, after)).toEqual(["id", "price"]);
  });
  it("suggests nothing when no column fits", () => {
    expect(suggestKeys(readCsv("a,b\n1,\n1,2", { header: true }), readCsv("a,b\n1,2", { header: true }))).toEqual([]);
  });
});

describe("normalizer", () => {
  it("compares numbers as text, so long ones keep every digit", () => {
    const n = normalizer({ sameNumbers: true });
    expect(["1.0", "+1", "01", "-0", "0.50", ".5", "-007.10"].map(n)).toEqual(["1", "1", "1", "0", "0.5", "0.5", "-7.1"]);
    expect(n("12345678901234567890")).not.toBe(n("12345678901234567891"));
    expect(["1,5", "1e5", "1-2", "", "abc", "1.2.3"].map(n)).toEqual(["1,5", "1e5", "1-2", "", "abc", "1.2.3"]);
  });
});
