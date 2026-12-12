import { describe, expect, it } from "vitest";
import { jsonToToml, serializeToml, tomlToJson, validateToml } from "../src/toml-validator";

describe("validateToml", () => {
  it("validates a simple key-value document", () => {
    const result = validateToml('title = "Hello"');
    expect(result.valid).toBe(true);
    expect(result.value).toEqual({ title: "Hello" });
  });

  it("validates tables and arrays", () => {
    const input = `[server]\nhost = "localhost"\nport = 8080\n\n[database]\nenabled = true\nports = [8000, 8001]`;
    const result = validateToml(input);
    expect(result.valid).toBe(true);
    expect(result.value).toEqual({
      server: { host: "localhost", port: 8080 },
      database: { enabled: true, ports: [8000, 8001] },
    });
  });

  it("rejects empty input", () => {
    const result = validateToml("");
    expect(result.valid).toBe(false);
    expect(result.error?.message).toMatch(/cannot be empty/i);
  });

  it("rejects whitespace-only input", () => {
    const result = validateToml("   \n\t  ");
    expect(result.valid).toBe(false);
  });

  it("reports a syntax error with line and column", () => {
    const result = validateToml("name = \"ok\"\nport = \"not a number");
    expect(result.valid).toBe(false);
    expect(result.error?.line).toBeGreaterThanOrEqual(1);
    expect(result.error?.message).toBeTruthy();
  });

  it("rejects a duplicate key", () => {
    const result = validateToml("name = \"a\"\nname = \"b\"");
    expect(result.valid).toBe(false);
  });
});

describe("tomlToJson", () => {
  it("converts valid TOML to JSON", () => {
    const json = tomlToJson('title = "TOML Example"');
    expect(JSON.parse(json)).toEqual({ title: "TOML Example" });
  });

  it("throws a readable error for invalid TOML", () => {
    expect(() => tomlToJson("name = ")).toThrow(/line/i);
  });

  it("uses custom indentation", () => {
    const json = tomlToJson("[a]\nb = 1", { indent: 4 });
    expect(json).toContain("    \"b\":");
  });

  it("handles dates and big integers", () => {
    const json = tomlToJson('dob = 1979-05-27T07:32:00Z\nbig = 9223372036854775807');
    const parsed = JSON.parse(json);
    expect(parsed.dob).toMatch(/^1979-05-27T07:32:00/);
    expect(typeof parsed.big).toBe("string");
    expect(parsed.big).toBe("9223372036854775807");
  });
});

describe("jsonToToml and serializeToml", () => {
  it("round-trips tables, arrays of tables, nested tables, quoted keys and multi-line strings", () => {
    const originalToml = `title = "Toolwright"
description = """
Line one
Line two with "quotes" and \\\\backslash\\\\"""

[package]
name = "toolwright"
"special.key" = true
tags = ["local", "private"]

[package.meta]
stars = 0

[[authors]]
name = "Ada"
role = "maintainer"

[[authors]]
name = "Grace"
role = "reviewer"
`;
    const json = tomlToJson(originalToml);
    const backToToml = jsonToToml(json);
    expect(backToToml).toContain("[package]");
    expect(backToToml).toContain("[[authors]]");
    expect(backToToml).toContain('"""');
    expect(backToToml).toContain('"special.key" = true');

    const reparsed = validateToml(backToToml);
    expect(reparsed.valid).toBe(true);
    expect(JSON.parse(tomlToJson(backToToml))).toEqual(JSON.parse(json));
  });

  it("serializes native Date objects as RFC 3339 TOML offset date-times", () => {
    const toml = serializeToml({
      release: new Date("2026-12-12T07:30:00.000Z"),
      count: 3,
    });
    expect(toml).toContain("release = 2026-12-12T07:30:00.000Z");
    const parsed = validateToml(toml);
    expect(parsed.valid).toBe(true);
  });

  it("rejects null values with the exact key path and rejects non-object roots or bad JSON", () => {
    expect(() => jsonToToml('{"user":{"middle":null}}')).toThrow(/TOML cannot represent null \(found at "user\.middle"\)/);
    expect(() => jsonToToml('{"items":[1,null,3]}')).toThrow(/TOML cannot represent null \(found at "items\[1\]"\)/);
    expect(() => jsonToToml("[1, 2, 3]")).toThrow(/top-level object/);
    expect(() => jsonToToml("")).toThrow(/cannot be empty/i);
    expect(() => jsonToToml("{bad json")).toThrow(/Invalid JSON/);
    expect(() => jsonToToml(`{"a":"${"x".repeat(1_000_005)}"}`)).toThrow(/limit/i);
  });

  it("handles mixed arrays with inline tables cleanly", () => {
    const toml = jsonToToml('{"mixed":[1,{"a":2}]}');
    expect(toml).toContain("mixed = [1, { a = 2 }]");
    const reparsed = validateToml(toml);
    expect(reparsed.valid).toBe(true);
    expect(JSON.parse(tomlToJson(toml))).toEqual({ mixed: [1, { a: 2 }] });
  });
});
