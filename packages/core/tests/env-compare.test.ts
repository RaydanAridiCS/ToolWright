import { describe, expect, it } from "vitest";
import { ENV_LIMITS, compareEnv, envExample, envToCompose, envToJson, envValues, isExampleName, isPlaceholder, parseEnv } from "../src/env-compare";

// Every value here is invented. Keys are put together at run time, so no scanner takes this file for a leak.
const mixed = (n: number) => "a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8s9T0u1V2w3X4y5Z6".repeat(3).slice(0, n);
const KEY = `-----BEGIN PRIVATE KEY-----\n${mixed(64)}\n${mixed(30)}==\n-----END PRIVATE KEY-----`;

const values = (text: string) => Object.fromEntries(envValues(parseEnv(text)));
const problems = (text: string) => parseEnv(text).problems.map(({ kind, line, name }) => `${kind} ${line} ${name ?? "-"}`);

describe("reading", () => {
  it.each([
    ["a plain value", "A=basic", { A: "basic" }],
    ["empty lines and comments", "\n# note\n  # note 2\nA=1\n\n", { A: "1" }],
    ["spaces around the value", "A=   some value   ", { A: "some value" }],
    ["spaces around the sign", "A = 1\nB =2\nC= 3", { A: "1", B: "2", C: "3" }],
    ["an empty value", "A=\nB=''\nC=\"\"\nD=   ", { A: "", B: "", C: "", D: "" }],
    ["single quotes", "A='  kept  '", { A: "  kept  " }],
    ["double quotes with line breaks", 'A="one\\ntwo\\rthree\\tfour"', { A: "one\ntwo\rthree\\tfour" }],
    ["no line breaks between single quotes", "A='one\\ntwo'", { A: "one\\ntwo" }],
    ["backticks", "A=`It's \"both\"`", { A: `It's "both"` }],
    ["quotes inside a value", 'A={"foo": "bar"}', { A: '{"foo": "bar"}' }],
    ["quotes at both ends that do not belong together", `A="a" and "b"`, { A: `a" and "b` }],
    ["escaped quotes", `A="say \\"hi\\""\nB='it\\'s'`, { A: `say \\"hi\\"`, B: "it\\'s" }],
    ["an escaped quote before a #", `A="say \\"hi # there"\nB='it\\'s # here'`, { A: `say \\"hi # there`, B: "it\\'s # here" }],
    ["a backslash before the last quote", "A='C:\\dir\\'\nB=2", { A: "C:\\dir\\", B: "2" }],
    ["a comment after a value", "A=1 # one\nB='2' # two\nC=\"#3\"#three", { A: "1", B: "2", C: "#3" }],
    ["a # without a space", "A=pass#word", { A: "pass" }],
    ["only a comment", "A=# nothing\nB= # nothing", { A: "", B: "" }],
    ["export", "export A=1\n  export   B='2'\nexport=3", { A: "1", B: "2", export: "3" }],
    ["a colon", "A: 1\nB:2\nC: 'three'", { A: "1", C: "three" }],
    ["values over several lines", `A="one\ntwo\n\nthree"\nB='x\ny' # z\nC=1`, { A: "one\ntwo\n\nthree", B: "x\ny", C: "1" }],
    ["a name that is there twice", "A=1\nA=2", { A: "2" }],
    ["dots and hyphens in names", "a.b-c=1", { "a.b-c": "1" }],
    ["an equals sign in the value", "A=b=c==", { A: "b=c==" }],
    ["Windows and old Mac line ends, and a byte order mark", "\ufeffA=1\r\nB=2\rC=3", { A: "1", B: "2", C: "3" }],
    ["a quote that never ends", "A='open\nB=2", { A: "'open", B: "2" }],
    ["a reference to another name", "A=1\nB=${A}/x", { A: "1", B: "${A}/x" }],
    ["a name such as __proto__", "__proto__=1\nconstructor=2", Object.fromEntries([["__proto__", "1"], ["constructor", "2"]])],
    ["lines without a sign", "hello\nA=1\nexport B", { A: "1" }],
    ["nothing", "", {}],
  ])("reads %s", (_, text, expected) => {
    expect(values(text)).toEqual(expected);
  });

  it("counts lines right after a value over several lines", () => {
    const { entries } = parseEnv('A="1\n2\n3"\n\nB=1');
    expect(entries.map(({ name, line, lastLine }) => [name, line, lastLine])).toEqual([["A", 1, 3], ["B", 5, 5]]);
  });

  it("names the problems with their line, and never with a value", () => {
    expect(problems("A=1\nB=2\nA=3")).toEqual(["repeated 3 A"]);
    expect(problems("A = 1\nB= 2\nC=\nD= # x\nE: 1")).toEqual(["spaces 1 A", "spaces 2 B"]);
    expect(problems("A=two words\nB='two words'\nC=\"a\" b")).toEqual(["quotes 1 A", "quotes 3 C"]);
    expect(problems("A=pass#word\nB=x # y\nC='a#b'")).toEqual(["cut 1 A"]);
    expect(problems("A=\"open\nB=1")).toEqual(["open 1 A"]);
    expect(problems("hello\nwhat is this\nA=1\nB")).toEqual(["unread 1 -", "unread 4 -"]);
    expect(parseEnv("hello\nwhat\nA=1").problems[0]).toMatchObject({ line: 1, lastLine: 2 });
    expect(problems("A=changeme\nB=<your key>\nC=sk_abc")).toEqual(["placeholder 1 A", "placeholder 2 B"]);
    expect(parseEnv("A=changeme", { example: true }).problems).toEqual([]);
    const hidden = parseEnv(`A = Secret1 x#Secret2\nA="Secret3\nSecret4 Secret5\n${KEY}`);
    expect(JSON.stringify(hidden.problems)).not.toMatch(/Secret|BEGIN|a1B2/);
  });

  it("does not take the lines of a private key for names", () => {
    const { entries, problems: found } = parseEnv(`A=1\nKEY=${KEY}\nB=2`);
    expect(entries.map(({ name }) => name)).toEqual(["A", "KEY", "B"]);
    expect(found).toEqual([{ kind: "quotes", line: 2, lastLine: 5, name: "KEY" }]);
    expect(parseEnv(`KEY="${KEY}"\nB=2`)).toMatchObject({ problems: [], entries: [{ value: KEY }, { name: "B" }] });
    expect(parseEnv(`${mixed(64)}==\nA=1`).entries.map(({ name }) => name)).toEqual(["A"]);
  });

  it("knows placeholders, and files that are made of them", () => {
    for (const text of ["changeme", "CHANGE_ME", "change-this", "replace me", "your-api-key", "your_password", "my-secret", "<token>", "[token]", "{{token}}", "xxx", "XXXXXXXX", "...", "***", "TODO", "tbd", "put-key-here", "insert your key", "enter the password"]) expect(isPlaceholder(text), text).toBe(true);
    for (const text of ["", "production", "localhost", "yourdomain", "https://example.com", "true", "0", "x", "settings", "there", mixed(30)]) expect(isPlaceholder(text), text).toBe(false);
    for (const name of [".env.example", "env.sample", ".env.template", "example.env", ".env.dist"]) expect(isExampleName(name), name).toBe(true);
    for (const name of [".env", ".env.local", ".env.production", "examples.env", "distribution"]) expect(isExampleName(name), name).toBe(false);
  });

  it("refuses a file with too many names, and stays quick", () => {
    expect(() => parseEnv(Array.from({ length: ENV_LIMITS.names + 1 }, (_, i) => `A${i}=1`).join("\n"))).toThrow("more than 5,000 names");
    const start = performance.now();
    for (const part of ["'", '"', "A='\n", 'A="\\"', "\\'", "#", "export ", "A=", " ", "-----BEGIN ", "A=-----BEGIN \n", "A: ", "=", "a "]) {
      try {
        envExample(parseEnv(part.repeat(100_000 / part.length)));
      } catch (err) {
        expect((err as Error).message).toContain("names");
      }
    }
    expect(performance.now() - start).toBeLessThan(4000);
  });
});

describe("comparing", () => {
  it("shows what is missing, empty, different and the same", () => {
    const files = ["A=1\nB=2\nC=\nD=x\nE=", "B=2\nA=1\nC=3\nD=y\nE=\nF=1"].map((text) => parseEnv(text));
    expect(compareEnv(files).map(({ name, status }) => [name, status])).toEqual([["A", "same"], ["B", "same"], ["C", "empty"], ["D", "different"], ["E", "same"], ["F", "missing"]]);
  });

  it("tells which files have the same value, without the value", () => {
    const [row] = compareEnv(["A=one", "A=two", "A=one", "", "A="].map((text) => parseEnv(text)));
    expect(row).toEqual({ name: "A", status: "missing", cells: [{ state: "set", group: 0 }, { state: "set", group: 1 }, { state: "set", group: 0 }, { state: "missing", group: null }, { state: "empty", group: null }] });
    expect(compareEnv([])).toEqual([]);
  });
});

describe("a copy without values", () => {
  const FILE = `# Database
DB_URL="postgres://app:Sommer2024@db.example.com/app" # main one
export DB_POOL=10

# OLD_KEY=${mixed(24)}
#   export OTHER = Sommer2024
# password: Sommer2024
# The pool of Sommer2024 is small
API_KEY=${mixed(40)}#tail-of-key


DB_POOL=20
KEY='${KEY}'
NOTE=short # see ${mixed(40)}
`;

  it("keeps names, comments and order, and no value", () => {
    const { text, names, leftOut } = envExample(parseEnv(FILE));
    expect(text).toBe("# Database\nDB_URL= # main one\nexport DB_POOL=\n\n# OLD_KEY=\n#   export OTHER =\nAPI_KEY=\n\nKEY=\nNOTE=\n");
    expect(names).toBe(5);
    expect(leftOut).toEqual([7, 8, 17]);
    expect(text).not.toMatch(/tail-of-key|Sommer2024/);
    expect([...envValues(parseEnv(text)).values()].every((value) => value === "")).toBe(true);
  });

  it("leaves out a comment that repeats a value of the file", () => {
    expect(envExample(parseEnv("# now it is Garden-door\nA=Garden-door\n# fine")).text).toBe("A=\n# fine\n");
  });

  it("leaves out a comment with a password or a login that stands nowhere else in the file", () => {
    const old = ["# password: Winter2019x", "# was postgres://app:Winter2019x@old.example.com/app"];
    for (const comment of old) expect(envExample(parseEnv(`${comment}\nA=1\nB=2 ${comment}`))).toEqual({ text: "A=\nB=\n", names: 2, leftOut: [1, 3] });
  });

  it("adds names that only other files have", () => {
    expect(envExample(parseEnv("A=1"), ["A", "B", "C"])).toEqual({ text: "A=\n\nB=\nC=\n", names: 3, leftOut: [] });
    expect(envExample(parseEnv(""), ["B"]).text).toBe("B=\n");
  });
});

describe("other forms", () => {
  it("writes JSON and the part of a Compose file", () => {
    const file = parseEnv(`A=1\nA=2\nNO=yes\nPRICE='5$ "x"'\nLINES="a\\nb"\na.b=ü\nE=`);
    expect(JSON.parse(envToJson(file))).toEqual({ A: "2", NO: "yes", PRICE: '5$ "x"', LINES: "a\nb", "a.b": "ü", E: "" });
    expect(envToCompose(file)).toBe(`environment:\n  A: "2"\n  "NO": "yes"\n  PRICE: "5$$ \\"x\\""\n  LINES: "a\\nb"\n  "a.b": "ü"\n  E: ""\n`);
    expect(envToCompose(parseEnv(""))).toBe("environment: {}\n");
    expect(envToJson(parseEnv("__proto__=1"))).toBe('{\n  "__proto__": "1"\n}\n');
  });
});
