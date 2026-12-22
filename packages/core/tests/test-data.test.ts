import { describe, expect, it } from "vitest";
import { readCsv } from "../src/csv-table";
import { UUID_REGEX } from "../src/ids";
import {
  COLUMN_TYPES,
  TEST_DATA_DIALECTS,
  columnProblems,
  guessColumns,
  safeColumns,
  sqlName,
  sqlValue,
  testDataParts,
  testRows,
  type DataColumn,
  type DataValue,
  type TestDataOptions,
} from "../src/test-data";

const ALL: DataColumn[] = [
  { name: "id", type: "row" },
  { name: "name", type: "name" },
  { name: "first", type: "name", part: "first" },
  { name: "email", type: "email" },
  { name: "phone", type: "phone" },
  { name: "address", type: "address" },
  { name: "city", type: "address", part: "city" },
  { name: "born", type: "date", from: "1980-02-28", to: "1980-03-02" },
  { name: "seen", type: "date", part: "time" },
  { name: "price", type: "number", from: "-1.5", to: "2.25", decimals: 2 },
  { name: "state", type: "choice", choices: ["open", "it's paid", 'a "quoted", one', "back\\slash\nline"] },
  { name: "note", type: "text", words: 6, empty: 30 },
  { name: "key", type: "uuid" },
  { name: "active", type: "boolean" },
];
const file = (options: Partial<TestDataOptions>) => [...testDataParts({ columns: ALL, seed: "shop", rows: 1200, format: "json", ...options })].join("");
const rowsOf = (columns: DataColumn[], count = 2000, seed = "x") => [...testRows(columns, seed, count)];
const valuesOf = (column: Omit<DataColumn, "name">, count?: number) => rowsOf([{ name: "a", ...column }], count).map(([value]) => value as DataValue);

describe("rows", () => {
  it("gives the same file for the same seed, and another one for another seed", () => {
    for (const format of ["json", "csv", "sql"] as const) {
      expect(file({ format })).toBe(file({ format }));
      expect(file({ format })).not.toBe(file({ format, seed: "shop2" }));
    }
    // Written down, so that a later change of the code cannot quietly change what a saved link gives.
    expect(rowsOf(ALL.slice(0, 7), 2, "shop")).toMatchInlineSnapshot(`
      [
        [
          1,
          "Kai Quinn",
          "Kai",
          "kai.quinn1@example.net",
          "+1 413-555-0154",
          "244 Church Lane, 51889 Newton",
          "Fairwood",
        ],
        [
          2,
          "Nils Brown",
          "Nils",
          "nils.brown2@example.com",
          "+1 303-555-0154",
          "101 Maple Road, 65793 Redwood",
          "Southford",
        ],
      ]
    `);
  });

  it("leaves the first rows and the other columns as they are", () => {
    expect(rowsOf(ALL, 10)).toEqual(rowsOf(ALL, 500).slice(0, 10));
    expect(rowsOf(ALL.slice(0, 5), 50)).toEqual(rowsOf(ALL, 50).map((row) => row.slice(0, 5)));
    // Empty cells do not move the values after them.
    const some = valuesOf({ type: "number", empty: 50 });
    expect(some.every((value, i) => value === null || value === valuesOf({ type: "number" })[i])).toBe(true);
  });

  it("uses only addresses and numbers that belong to nobody", () => {
    const emails = valuesOf({ type: "email" }, 20_000) as string[];
    expect(new Set(emails).size).toBe(20_000);
    expect(emails.filter((email) => !/^[a-z]+\.[a-z]+\d+@example\.(?:com|net|org)$/.test(email))).toEqual([]);
    expect((valuesOf({ type: "phone" }) as string[]).filter((phone) => !/^\+1 [2-4]\d\d-555-01\d\d$/.test(phone))).toEqual([]);
  });

  it("keeps the email and the name of a row together", () => {
    expect(rowsOf([{ name: "n", type: "name" }, { name: "l", type: "name", part: "last" }, { name: "e", type: "email" }], 300).every(([name, last, email]) => String(name).endsWith(` ${String(last)}`) && String(email).startsWith(`${String(name).split(" ")[0]?.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()}.`))).toBe(true);
  });

  it("stays inside the limits, and reaches both ends", () => {
    const prices = valuesOf({ type: "number", from: "-0.02", to: "0.02", decimals: 2 }) as number[];
    expect([...new Set(prices)].sort((a, b) => a - b)).toEqual([-0.02, -0.01, 0, 0.01, 0.02]);
    expect([...new Set(valuesOf({ type: "number", from: "3", to: "5" }))].sort()).toEqual([3, 4, 5]);
    expect([...new Set(valuesOf({ type: "date", from: "2024-02-28", to: "2024-03-01" }))].sort()).toEqual(["2024-02-28", "2024-02-29", "2024-03-01"]);
    expect((valuesOf({ type: "date", part: "time", from: "2024-02-28", to: "2024-02-28" }) as string[]).filter((at) => !/^2024-02-28T\d\d:\d\d:\d\dZ$/.test(at))).toEqual([]);
    expect(new Set(valuesOf({ type: "choice", choices: [" a ", "b", ""] }))).toEqual(new Set(["a", "b"]));
    expect((valuesOf({ type: "uuid" }) as string[]).every((id) => UUID_REGEX.test(id) && id[14] === "4")).toBe(true);
    const texts = valuesOf({ type: "text", words: 5 }) as string[];
    expect(new Set(texts.map((text) => text.split(" ").length))).toEqual(new Set([3, 4, 5]));
    for (const { value: type } of COLUMN_TYPES.filter(({ value }) => ["name", "email", "address", "text"].includes(value))) expect(Math.max(...(valuesOf({ type, longest: 14, words: 9 }) as string[]).map((text) => text.length))).toBeLessThanOrEqual(14);
    expect(valuesOf({ type: "email", longest: 20 }, 3)).toEqual([expect.stringMatching(/^u1@/), expect.stringMatching(/^u2@/), expect.stringMatching(/^u3@/)]);
  });

  it("leaves the asked share empty", () => {
    const share = (empty: number) => valuesOf({ type: "name", empty }, 10_000).filter((value) => value === null).length / 10_000;
    expect([share(0), share(100)]).toEqual([0, 1]);
    expect(share(30)).toBeGreaterThan(0.28);
    expect(share(30)).toBeLessThan(0.32);
  });

  it("says what has to be changed first", () => {
    const why = (...columns: DataColumn[]) => columnProblems(columns).map(({ column, text }) => `${column} ${text}`);
    expect(why(...ALL)).toEqual([]);
    expect(why({ name: " ", type: "row" }, { name: "a", type: "row" }, { name: "A", type: "row" })).toEqual(["0 The column needs a name.", "2 Another column has this name."]);
    expect(why({ name: "a", type: "number", from: "5", to: "1" })[0]).toContain("From is larger");
    expect(why({ name: "a", type: "number", from: "x" })[0]).toContain("must be numbers");
    expect(why({ name: "a", type: "number", to: "9999999999999", decimals: 6 })[0]).toContain("too large");
    expect(why({ name: "a", type: "date", from: "2024-02-30" })[0]).toContain("must be dates");
    expect(why({ name: "a", type: "date", from: "2024-02-02", to: "2024-02-01" })[0]).toContain("later");
    expect(why({ name: "a", type: "choice", choices: [" "] })[0]).toContain("empty");
  });
});

describe("columns of a shared link", () => {
  it("keeps what it knows, and nothing else", () => {
    expect(safeColumns(ALL)).toEqual(ALL);
    expect(safeColumns(JSON.parse('[null, 5, {"type":"card"}, {"type":"text","name":7,"words":1e9,"longest":-4,"part":"x","empty":"all","extra":1}, {"type":"name","name":"n","part":"last","decimals":3.7}]'))).toEqual([{ name: "", type: "text", words: 200, longest: 1 }, { name: "n", type: "name", part: "last", decimals: 4 }]);
    for (const value of [undefined, null, "x", {}, 4]) expect(safeColumns(value)).toEqual([]);
    expect(safeColumns(Array.from({ length: 500 }, () => ({ type: "row", name: "x".repeat(500) })))).toHaveLength(40);
  });
});

describe("files", () => {
  it("writes JSON that reads back the same", () => {
    const rows = JSON.parse(file({})) as Record<string, DataValue>[];
    expect(rows.map((row) => Object.values(row))).toEqual(rowsOf(ALL, 1200, "shop"));
    expect(Object.keys(rows[0]!)).toEqual(ALL.map(({ name }) => name));
    expect(file({ rows: 1 }).split("\n")).toHaveLength(4);
  });

  it("writes CSV that reads back the same", () => {
    const { header, rows, problems } = readCsv(file({ format: "csv" }), { header: true });
    expect([header, problems]).toEqual([ALL.map(({ name }) => name), []]);
    expect(rows).toEqual(rowsOf(ALL, 1200, "shop").map((row) => row.map((value) => (value === null ? "" : String(value)))));
  });

  it("writes SQL that a real SQLite reads back the same", () => {
    const { DatabaseSync } = process.getBuiltinModule("node:sqlite");
    const db = new DatabaseSync(":memory:");
    const table = `odd "table'`;
    const columns = [...ALL, { name: `col "x" ]\`'`, type: "row" as const }];
    db.exec(`CREATE TABLE ${sqlName(table, "sqlite")} (${columns.map(({ name }) => sqlName(name, "sqlite")).join(", ")})`);
    db.exec(file({ columns, format: "sql", dialect: "sqlite", table }));
    const rows = db.prepare(`SELECT * FROM ${sqlName(table, "sqlite")}`).all().map((row) => Object.values(row as object));
    const seen = ALL.findIndex(({ name }) => name === "seen");
    expect(rows).toEqual(rowsOf(columns, 1200, "shop").map((row) => row.map((value, i) => (typeof value === "boolean" ? Number(value) : i === seen ? String(value).replace("T", " ").replace("Z", "") : value))));
    db.close();
  });

  it("escapes quotes in each dialect", () => {
    const evil = "O'Brien\\'; DROP TABLE x;--";
    expect(TEST_DATA_DIALECTS.map(({ value }) => sqlValue(evil, value))).toEqual(["'O''Brien\\''; DROP TABLE x;--'", "'O''Brien\\\\''; DROP TABLE x;--'", "'O''Brien\\''; DROP TABLE x;--'", "'O''Brien\\''; DROP TABLE x;--'"]);
    expect(TEST_DATA_DIALECTS.map(({ value }) => sqlName("a\"b`c]d", value))).toEqual(['"a""b`c]d"', '`a"b``c]d`', '"a""b`c]d"', '[a"b`c]]d]']);
    expect(TEST_DATA_DIALECTS.map(({ value }) => sqlValue(true, value))).toEqual(["TRUE", "TRUE", "1", "1"]);
    expect(TEST_DATA_DIALECTS.map(({ value }) => sqlValue("Zoë", value))).toEqual(["'Zoë'", "'Zoë'", "'Zoë'", "N'Zoë'"]);
    expect(TEST_DATA_DIALECTS.map(({ value }) => sqlValue("2024-01-01T10:00:00Z", value, true))).toEqual(["'2024-01-01 10:00:00'", "'2024-01-01 10:00:00'", "'2024-01-01 10:00:00'", "'2024-01-01T10:00:00'"]);
    expect(sqlValue(null, "mysql")).toBe("NULL");
    expect(sqlValue("a\0b", "postgresql")).toBe("'ab'");
  });

  it("starts a new INSERT every 500 rows, and names a schema", () => {
    const sql = file({ format: "sql", table: "shop.orders", columns: ALL.slice(0, 1), rows: 1001 });
    expect(sql.match(/INSERT INTO "shop"\."orders" \("id"\) VALUES\n/g)).toHaveLength(3);
    expect(sql.match(/;\n/g)).toHaveLength(3);
    expect(sql.endsWith("  (1001);\n")).toBe(true);
    expect(file({ format: "sql", columns: ALL.slice(0, 1), rows: 500 }).match(/INSERT/g)).toHaveLength(1);
  });
});

describe("guessing", () => {
  const guess = (text: string) => {
    const found = guessColumns(text);
    if (!found.ok) throw new Error(found.error);
    return found;
  };
  const brief = (text: string) => guess(text).columns.map(({ name, type, part }) => `${name}: ${type}${part ? ` ${part}` : ""}`);

  it("reads a JSON sample", () => {
    const sample = JSON.stringify({ total: 4, users: ["paid", "open", "paid", "open"].map((status, i) => ({ id: i + 7, fullName: "x", contactEmail: "a@b.c", status, price: 9.5 + i, age: 30, vip: i > 1, createdAt: "2025-01-0" + (i + 1) + "T10:00:00Z", born: "1990-05-05", ref: "0b5e1f0c-1111-4222-8333-444455556666", bio: null, tags: ["a"] })) });
    expect(brief(sample)).toEqual(["id: row", "fullName: name full", "contactEmail: email", "status: choice", "price: number", "age: number", "vip: boolean", "createdAt: date time", "born: date date", "ref: uuid", "bio: text", "tags: text"]);
    const { columns } = guess(sample);
    expect(columns[3]?.choices).toEqual(["paid", "open"]);
    expect(columns[4]).toMatchObject({ from: "9.5", to: "12.5", decimals: 1 });
    expect(columns[7]).toMatchObject({ from: "2025-01-01", to: "2025-01-04" });
    expect(guess('[{"a":1},{"b":"x"},{"a":3}]').columns.map(({ name, empty }) => [name, empty])).toEqual([["a", 33], ["b", 67]]);
  });

  it("does not take names or texts of people over into a list", () => {
    const people = JSON.stringify(Array.from({ length: 8 }, (_, i) => ({ customer: ["Ann Real", "Bob Real"][i % 2], mail: "ann@real.example", remark: `Call ${i}` })));
    expect(JSON.stringify(guess(people))).not.toMatch(/Real|real|Call/);
  });

  it("reads CREATE TABLE statements", () => {
    const table = guess(`-- orders, "old"
      CREATE TABLE IF NOT EXISTS public."Orders" (
        id bigserial PRIMARY KEY, /* the key, (really) */
        customer_name varchar(80) NOT NULL,
        email character varying(20) UNIQUE,
        status varchar(10) DEFAULT 'open, new' CHECK (status IN ('open', 'it''s paid')),
        total numeric(6, 2) NOT NULL DEFAULT 0.00,
        paid boolean, ref uuid DEFAULT gen_random_uuid(),
        created_at timestamp with time zone DEFAULT now(),
        birthday date, note text,
        CONSTRAINT positive CHECK (total >= 0),
        FOREIGN KEY (ref) REFERENCES other (id)
      ); CREATE TABLE second (x int);`);
    expect(table.table).toBe("public.Orders");
    expect(table.columns.map(({ name, type }) => `${name}: ${type}`)).toEqual(["id: row", "customer_name: name", "email: email", "status: choice", "total: number", "paid: boolean", "ref: uuid", "created_at: date", "birthday: date", "note: text"]);
    expect(table.columns[1]?.longest).toBe(80);
    expect(table.columns[2]?.longest).toBe(20);
    expect(table.columns[3]?.choices).toEqual(["open", "it's paid"]);
    expect(table.columns[4]).toMatchObject({ to: "1000", decimals: 2 });
    expect(table.columns[7]?.part).toBe("time");
  });

  it("reads the dialects of MySQL and SQL Server", () => {
    expect(brief("create table `shop`.`users` (`id` int unsigned not null auto_increment, `role` enum('admin','user') not null, `active` tinyint(1), `price` decimal(4,2), `phone number` varchar(30), primary key (`id`), key `r` (`role`)) engine=InnoDB")).toEqual(["id: row", "role: choice", "active: boolean", "price: number", "phone number: phone"]);
    expect(guess("create table x (price decimal(4,2))").columns[0]?.to).toBe("99");
    expect(brief("create table x (id int primary key, other_id int)")).toEqual(["id: row", "other_id: number"]);
    expect(brief("create table x (nr int, other_id int, constraint pk primary key (nr))")).toEqual(["nr: row", "other_id: number"]);
    expect(brief("CREATE TABLE [dbo].[Users] ([Id] INT IDENTITY(1,1) NOT NULL, [FirstName] NVARCHAR(50) NULL, [Joined] DATETIME2(7), [Token] UNIQUEIDENTIFIER, [Notes] NVARCHAR(MAX), CONSTRAINT [PK] PRIMARY KEY CLUSTERED ([Id] ASC))")).toEqual(["Id: row", "FirstName: name first", "Joined: date time", "Token: uuid", "Notes: text"]);
    expect(guess("CREATE TABLE [dbo].[Users] ([Id] INT)").table).toBe("dbo.Users");
    expect(brief("create table t (key text, index varchar(20), index_no int, INDEX byKey (key), KEY (index_no), check_in date, primary_mail text)")).toEqual(["key: text", "index: text", "index_no: number", "check_in: date date", "primary_mail: email"]);
  });

  it("says why a text cannot be read", () => {
    const why = (text: string) => {
      const found = guessColumns(text);
      return found.ok ? "" : found.error;
    };
    expect(why("")).toContain("nothing to read");
    expect(why("{a:1}")).toContain("not valid JSON");
    expect(why("[1,2]")).toContain("no object");
    expect(why("select 1")).toContain("no CREATE TABLE");
    expect(why("create table a (b int")).toContain("closing bracket");
    expect(why("create table a (primary key (b))")).toContain("No columns");
    expect(why(`create table a (${Array.from({ length: 41 }, (_, i) => `c${i} int`).join(",")})`)).toContain("41 columns");
    expect(why(JSON.stringify(Object.fromEntries(Array.from({ length: 41 }, (_, i) => [`c${i}`, 1]))))).toContain("41 names");
    for (const text of ["create table ".repeat(5000), `create table a (${"(".repeat(20_000)}`, `create table a (${"x int,".repeat(20)}'`, `create table a (${"a ".repeat(20_000)})`]) expect(() => guessColumns(text)).not.toThrow();
  });

  it("makes columns that work at once", () => {
    for (const text of ['{"a":5,"b":"2024-05-05","c":"x y","d":0.25}', "create table a (b decimal(2,2), c varchar(1), d enum('a'), e int primary key)"]) {
      const { columns } = guess(text);
      expect(columnProblems(columns)).toEqual([]);
      expect(rowsOf(columns, 20)).toHaveLength(20);
    }
  });
});
