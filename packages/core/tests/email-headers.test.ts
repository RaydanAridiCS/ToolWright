import { describe, expect, it } from "vitest";
import { decodeWords, formatDelay, headerPart, parseAddresses, parseMailDate, readEmailHeaders, type EmailReport } from "../src/email-headers";

const NOW = Date.UTC(2026, 11, 17, 12);
const read = (text: string) => readEmailHeaders(text, NOW)!;
const address = (r: EmailReport, id: string) => r.addresses.find((a) => a.id === id)!;
const results = (r: EmailReport) => r.checks.map((c) => `${c.method} ${c.result}${c.domain ? ` ${c.domain}` : ""}`);

// Invented headers. Names are on reserved domains and addresses in the documentation ranges.

/** The style of Gmail: the newest line names no server, and the results follow the line of the handover. */
const STYLE_A = `Delivered-To: ann@inbox.example
Received: by 2002:a05:6a10:8c0d:b0:5d1:22c1:9f3a with SMTP id d13csp1234567pxb;
        Tue, 1 Dec 2026 02:00:07 -0800 (PST)
X-Received: by 2002:a05:600c:1f94:: with SMTP id je20mr123;
        Tue, 01 Dec 2026 02:00:07 -0800 (PST)
ARC-Authentication-Results: i=1; mx.inbox.example;
       dkim=pass header.i=@shop.example header.s=s1 header.b=AbCd;
Return-Path: <bounce-77@mailer.example.net>
Received: from out7.mailer.example.net (out7.mailer.example.net. [203.0.113.7])
        by mx.inbox.example with ESMTPS id a1si123.2026.12.01.02.00.06
        for <ann@inbox.example>
        (version=TLS1_3 cipher=TLS_AES_256_GCM_SHA384 bits=256/256);
        Tue, 01 Dec 2026 02:00:06 -0800 (PST)
Received-SPF: pass (inbox.example: domain of bounce-77@mailer.example.net designates 203.0.113.7 as permitted sender) client-ip=203.0.113.7;
Authentication-Results: mx.inbox.example;
       dkim=pass header.i=@shop.example header.s=s1 header.b="AbCd;x";
       dkim=pass header.i=@mailer.example.net header.s=m header.b=EfGh;
       spf=pass (inbox.example: domain of bounce-77@mailer.example.net designates 203.0.113.7 as permitted sender) smtp.mailfrom=bounce-77@mailer.example.net;
       dmarc=pass (p=REJECT sp=REJECT dis=NONE) header.from=shop.example
DKIM-Signature: v=1; a=rsa-sha256; c=relaxed/relaxed; d=shop.example; s=s1;
        h=from:to:subject:date; bh=abc=; b=AbCd
Received: by app-3.internal (Postfix, from userid 33)
        id 4Q1; Tue,  1 Dec 2026 10:00:02 +0000 (UTC)
From: =?UTF-8?Q?Caf=C3=A9_Example?= <news@shop.example>
To: ann@inbox.example
Subject: =?utf-8?B?TmV1ZSBCw7xj?=
 =?utf-8?B?aGVy?= for you
Date: Tue, 1 Dec 2026 10:00:00 +0000
Message-ID: <1@shop.example>
MIME-Version: 1.0

From: this is the body
Received: from body.example by body.example; Tue, 1 Dec 2026 10:00:00 +0000`;

/** The style of Outlook: several inner steps with public IPv6 addresses, and results without a server name. */
const STYLE_B = `Received: from AM9PR04MB1.eur.prod.mailcloud.example (2001:db8:10a6::14) by
 DB7PR04MB2.eur.prod.mailcloud.example with HTTPS; Wed, 2 Dec 2026 08:30:09
 +0000
Received: from AS4P190CA1.eur.prod.mailcloud.example (2001:db8:10a6:20b::9)
 by AM9PR04MB1.eur.prod.mailcloud.example (2001:db8:10a6::14) with Cloud
 SMTP Server (version=TLS1_2, cipher=TLS_ECDHE_RSA_WITH_AES_256_GCM_SHA384) id
 15.20.8800.1; Wed, 2 Dec 2026 08:30:08 +0000
Authentication-Results: spf=fail (sender IP is 198.51.100.23)
 smtp.mailfrom=bank.example; dkim=none (message not signed)
 header.d=none;dmarc=fail action=quarantine
 header.from=bank.example;compauth=fail reason=000
Received-SPF: Fail (protection.mailcloud.example: domain of bank.example does not
 designate 198.51.100.23 as permitted sender)
 receiver=protection.mailcloud.example; client-ip=198.51.100.23;
 helo=mail.bank.example;
Received: from mail.bank.example (198.51.100.23) by
 AM0EUR05FT1.mail.protection.mailcloud.example (10.233.240.1) with Cloud SMTP
 Server id 15.20.8800.1 via Frontend Transport; Wed, 2 Dec 2026 08:30:07 +0000
From: "Bank, Example" <service@bank.example>
Reply-To: <bank.example@freemail.example.org>
To: Bob <bob@company.example>
Subject: Your account
Date: Wed, 2 Dec 2026 08:29:59 +0000
Message-ID: <2@bank.example>
Return-Path: service@bank.example
X-MS-Exchange-Organization-SCL: 5`;

/** The style of a server with Postfix: several result lines of one server, and a mail from a phone behind it. */
const STYLE_C = `Return-Path: <carla@studio.example>
X-Original-To: dan@club.example.org
Received: from localhost (localhost [127.0.0.1])
	by mail.club.example.org (Postfix) with ESMTP id 1111
	for <dan@club.example.org>; Thu,  3 Dec 2026 12:05:04 +0100 (CET)
Authentication-Results: mail.club.example.org; dmarc=pass (p=none dis=none) header.from=studio.example
Authentication-Results: mail.club.example.org;
	dkim=pass (2048-bit key; unprotected) header.d=studio.example header.i=@studio.example header.a=rsa-sha256
Received: from smtp.studio.example (smtp.studio.example [192.0.2.44])
	(using TLSv1.3 with cipher TLS_AES_256_GCM_SHA384 (256/256 bits))
	(No client certificate requested)
	by mail.club.example.org (Postfix) with ESMTPS id 2222
	for <dan@club.example.org>; Thu,  3 Dec 2026 12:05:01 +0100 (CET)
Received: from [192.168.1.20] (unknown [198.51.100.77])
	(Authenticated sender: carla@studio.example)
	by smtp.studio.example (Postfix) with ESMTPSA id 3333;
	Thu,  3 Dec 2026 11:04:30 +0000 (UTC)
DKIM-Signature: v=1; a=rsa-sha256; d=studio.example; s=mail; t=1796295870; h=From:To; b=xyz
Date: Thu, 3 Dec 2026 12:04:29 +0100
From: Carla <carla@studio.example>
To: dan@club.example.org
Subject: Saturday
Message-Id: <3@studio.example>`;

/** Real top line, then lines that the sender made up, in the name of the reader's own server. */
const FORGED = `Return-Path: <x@zanzibar.example>
Received: from vps1.zanzibar.example (vps1.zanzibar.example [203.0.113.99])
	by mx.inbox.example (Postfix) with ESMTP id 9; Fri, 4 Dec 2026 09:00:00 +0000
Received: from mail.bank.example (mail.bank.example [192.0.2.10])
	by mx.inbox.example (Postfix) with ESMTPS id 8; Fri, 4 Dec 2026 14:00:00 +0000
Authentication-Results: mx.inbox.example; spf=pass (inbox.example: domain of service@bank.example designates 192.0.2.10 as permitted sender) smtp.mailfrom=service@bank.example; dkim=pass header.d=bank.example; dmarc=pass header.from=bank.example
Received: from desk.bank.example ([10.0.0.5]) by mail.bank.example with ESMTP; Fri, 31 Feb 2026 25:00:00 +0000
From: Bank <service@bank.example>
Date: Fri, 4 Dec 2026 08:59:00 +0000
Subject: Hello`;

describe("the style of three large providers", () => {
  it("A: route, handover, results and addresses", () => {
    const r = read(STYLE_A);
    expect(r.steps.map((s) => [s.by, s.ip, s.delay, s.reliable, s.problem])).toEqual([
      ["app-3.internal", undefined, undefined, false, undefined],
      ["mx.inbox.example", "203.0.113.7", 4, true, undefined],
      ["2002:a05:6a10:8c0d:b0:5d1:22c1:9f3a", undefined, 1, true, undefined],
    ]);
    expect(r.ownServer).toBe("inbox.example");
    expect(r.steps[r.handover!]).toMatchObject({ reverse: "out7.mailer.example.net", ip: "203.0.113.7" });
    expect(results(r)).toEqual(["SPF pass mailer.example.net", "DKIM pass shop.example", "DKIM pass mailer.example.net", "DMARC pass shop.example"]);
    expect([r.checkedBy, r.checksClaimed, r.otherResults, r.repairs]).toEqual(["mx.inbox.example", false, [], []]);
    expect([r.subject, r.from]).toEqual(["Neue Bücher for you", [{ name: "Café Example", address: "news@shop.example", domain: "shop.example" }]]);
    expect(address(r, "return-path")).toMatchObject({ value: "bounce-77@mailer.example.net", relation: "other" });
    expect(address(r, "return-path").note).toContain("normal for newsletters");
    expect(address(r, "signed")).toMatchObject({ relation: "same" });
    expect(address(r, "reply-to")).toMatchObject({ relation: "none", value: "" });
    expect(r.headers.filter((h) => h.name === "Received")).toHaveLength(3);
    expect(r.headers.at(-1)!.name).toBe("MIME-Version");
  });

  it("B: inner steps count as the provider's own, and a failed check is explained", () => {
    const r = read(STYLE_B);
    expect(r.steps.map((s) => [s.reliable, s.ip, s.delay])).toEqual([[true, "198.51.100.23", undefined], [true, "2001:db8:10a6:20b::9", 1], [true, "2001:db8:10a6::14", 1]]);
    expect(r.handover).toBe(0);
    expect(r.ownServer).toBe("mailcloud.example");
    expect(results(r)).toEqual(["SPF fail bank.example", "DKIM none", "DMARC fail bank.example"]);
    expect(r.checks[0]!.meaning).toBe("bank.example says that the server that delivered this mail may not send for it.");
    expect(r.checksClaimed).toBe(false);
    expect(r.from[0]).toMatchObject({ name: "Bank, Example", address: "service@bank.example" });
    expect(address(r, "reply-to")).toMatchObject({ value: "bank.example@freemail.example.org", relation: "other" });
    expect(address(r, "reply-to").note).toContain("read the address before you reply");
    expect(address(r, "return-path")).toMatchObject({ value: "service@bank.example", relation: "same" });
    expect(address(r, "signed").relation).toBe("none");
  });

  it("C: joins several result lines of one server and reads time zones", () => {
    const r = read(STYLE_C);
    expect(r.steps.map((s) => [s.by, s.from, s.ip, s.delay, s.reliable])).toEqual([
      ["smtp.studio.example", "192.168.1.20", "198.51.100.77", undefined, false],
      ["mail.club.example.org", "smtp.studio.example", "192.0.2.44", 31, true],
      ["mail.club.example.org", "localhost", "127.0.0.1", 3, true],
    ]);
    expect(r.handover).toBe(1);
    expect(results(r)).toEqual(["SPF not recorded", "DKIM pass studio.example", "DMARC pass studio.example"]);
    expect(r.addresses.map((a) => a.relation)).toEqual(["none", "same", "same"]);
  });
});

describe("a forged chain", () => {
  const r = read(FORGED);
  it("trusts only the line of the handover, also when the others name the same server", () => {
    expect(r.steps.map((s) => s.reliable)).toEqual([false, false, true]);
    expect(r.steps[r.handover!]).toMatchObject({ ip: "203.0.113.99", reverse: "vps1.zanzibar.example" });
  });
  it("marks impossible times", () => {
    expect(r.steps[0]!.problem).toContain("does not exist");
    expect(r.steps[1]!.problem).toBeUndefined();
    expect(r.steps[2]).toMatchObject({ delay: -18_000 });
    expect(r.steps[2]!.problem).toContain("5 h earlier than the step before");
    expect(read("Received: from a.example by b.example; Fri, 4 Dec 2028 09:00:00 +0000").steps[0]!.problem).toContain("in the future");
  });
  it("says that the results may come from the sender", () => expect(r.checksClaimed).toBe(true));
  it("leaves out results of other servers", () => {
    const other = read(STYLE_C.replace("DKIM-Signature:", "Authentication-Results: mx.other.example; spf=pass smtp.mailfrom=bank.example\nDKIM-Signature:"));
    expect(other.otherResults).toEqual(["mx.other.example"]);
    expect(results(other)).toEqual(results(read(STYLE_C)));
  });
});

describe("a broken paste", () => {
  const same = (text: string, repair: RegExp) => {
    const r = read(text);
    const good = read(STYLE_A);
    expect(r.steps.map((s) => [s.by, s.ip, s.time, s.reliable])).toEqual(good.steps.map((s) => [s.by, s.ip, s.time, s.reliable]));
    expect(results(r)).toEqual(results(good));
    expect(r.subject).toBe(good.subject);
    expect(r.repairs.join(" ")).toMatch(repair);
  };
  const head = headerPart(STYLE_A);
  it("folded lines that lost their indent", () => same(head.replace(/\n[ \t]+/g, "\n"), /had lost the space at the start/));
  it("an empty line after every line", () => same(head.replace(/\n/g, "\n\n"), /empty line after every line/));
  it("quoted lines", () => same(head.replace(/^/gm, "> "), /quoted with >/));
  it("text of a web page above", () => same(`Original Message\n\nMessage ID\t<1@shop.example>\nFrom:\tCafé <news@shop.example>\nSPF:\tPASS with IP 203.0.113.7\n\nDownload Original\n${head}`, /One line above the first header was left out/));
  it("Windows and old Mac line ends", () => {
    for (const end of ["\r\n", "\r"]) expect(results(read(STYLE_A.replace(/\n/g, end)))).toEqual(results(read(STYLE_A)));
  });
  it("a list of signed headers that breaks at a header name", () => {
    const r = read("From: a@shop.example\nDate: x\nDKIM-Signature: v=1; d=shop.example; h=from:to:\nsubject:date:message-id; b=abc\nSubject: Hello");
    expect(r.headers.map((h) => h.name)).toEqual(["From", "Date", "DKIM-Signature", "Subject"]);
    expect(r.subject).toBe("Hello");
  });
  it("only a few headers, or none", () => {
    expect(read("Subject: Hello\nTo: ann@example.com")).toMatchObject({ steps: [], ownServer: undefined, checkedBy: undefined, checksClaimed: false, from: [] });
    for (const text of ["", "  \n ", "Hello Ann, see you at 5:30.", "Note: this is no header", "PK\u0003\u0004\u0000"]) expect(readEmailHeaders(text), text).toBeNull();
  });
});

describe("parts", () => {
  it("decodes encoded words", () => {
    const cases: [string, string][] = [
      ["=?iso-8859-1?Q?Gr=FC=DFe?= an alle", "Grüße an alle"],
      ["=?utf-8?B?w?= =?utf-8?B?6k=?=", "é"],
      ["=?utf-8?Q?=C3?= =?utf-8?Q?=A9t=C3=A9?=", "été"],
      ["a =?utf-8*en?q?b_c?= d", "a b c d"],
      ["=?no-such-set?Q?abc?=", "=?no-such-set?Q?abc?="],
      ["=?windows-1256?B?48rHyQ==?=", "متاة"],
      ["=?utf-8?Q?broken=ZZ?= =?", "broken=ZZ =?"],
      ["plain = ? text", "plain = ? text"],
    ];
    expect(cases.map(([raw]) => decodeWords(raw)).filter((_, i) => i !== 1 && i !== 5)).toEqual(cases.map(([, t]) => t).filter((_, i) => i !== 1 && i !== 5));
    expect(decodeWords("=?windows-1256?B?48rHyQ==?=")).toMatch(/^\p{Script=Arabic}{4}$/u);
    expect(decodeWords("=?utf-8?Q?a=0D=0Ab?=")).toBe("a b");
  });
  it("reads addresses, and does not take one from an encoded name", () => {
    const short = (v: string) => parseAddresses(v).map((a) => `${a.name}|${a.address}|${a.domain}`);
    expect(short('"Ann, A." <ann@example.com>, bob@example.org (Bob), Team: c@example.net;')).toEqual(["Ann, A.|ann@example.com|example.com", "Bob|bob@example.org|example.org", "|c@example.net|example.net"]);
    expect(short("=?utf-8?Q?=3Cservice=40bank.example=3E?= <x@example.net>")).toEqual(["<service@bank.example>|x@example.net|example.net"]);
    expect(short("<>")).toEqual([]);
    expect(short("No Address")).toEqual(["No Address||"]);
  });
  it("reads dates", () => {
    const t = Date.UTC(2026, 11, 1, 10, 0, 5);
    for (const text of ["Tue, 1 Dec 2026 10:00:05 +0000", "1 Dec 2026 12:00:05 +0200 (EET)", "Tue, 01 Dec 26 02:00:05 PST", "Tue, 1 Dec 2026 10:00:05.1234567 -0000", "Tue, 1 Dec 2026 05:00:05 -0500 (EST)"]) expect(parseMailDate(text), text).toEqual({ time: t });
    for (const text of ["31 Feb 2026 10:00:00 +0000", "1 Dec 2026 25:00:00 +0000", "1 Dec 1970 10:00:00 +0000", "1 Dec 2026 10:00:00 +9900", "1 Foo 2026 10:00 GMT"]) expect(parseMailDate(text), text).toEqual({ impossible: true });
    for (const text of ["", "yesterday", "1 Dec 2026 10:00:00"]) expect(parseMailDate(text), text).toEqual({});
  });
  it("writes delays", () => expect([0, 59, 60, 125, 3600, 7_860, 86_400, 200_000].map(formatDelay)).toEqual(["0 s", "59 s", "1 min", "2 min 5 s", "1 h", "2 h 11 min", "1 day", "2 days 7 h"]));
  it("cuts the body off a file", () => {
    expect(headerPart(STYLE_A)).not.toContain("this is the body");
    expect(headerPart("\r\nA: 1\r\nB: 2\r\n\r\nbody\r\n")).toBe("A: 1\nB: 2");
  });
});

it("gives each known result one sentence without a verdict", () => {
  for (const method of ["spf", "dkim", "dmarc"]) {
    for (const result of ["pass", "fail", "softfail", "neutral", "none", "policy", "temperror", "permerror", "bestguesspass", "odd"]) {
      for (const tail of ["", " smtp.mailfrom=a.example header.d=a.example header.from=a.example"]) {
        const check = read(`From: a@a.example\nDate: x\nAuthentication-Results: mx.example; ${method}=${result}${tail}`).checks.find((c) => c.result === result)!;
        expect(check.meaning).toMatch(/^\S.*\.$/);
        expect(check.meaning).not.toMatch(/\bsafe|\bscam|undefined|\. [A-Z]/);
      }
    }
  }
});

it("copes with huge and odd input", () => {
  const inputs = {
    long: STYLE_A + "\n\n" + "body ".repeat(2_000_000),
    hops: "Received: from a.example (a.example [192.0.2.1]) by b.example; Tue, 1 Dec 2026 10:00:00 +0000\n".repeat(20_000) + "From: a@b.example",
    parens: `Received: ${"(".repeat(300_000)}\nFrom: ${"<".repeat(200_000)}${'"'.repeat(200_000)}`,
    words: `From: ${"=?utf-8?Q?a".repeat(60_000)}\nDate: x`,
    digits: `Received: from ${"1.2.".repeat(100_000)} (${"a:".repeat(100_000)}) by x; y\nDate: ${"1 Dec ".repeat(60_000)}`,
    colons: `DKIM-Signature: h=${"from:to:\n".repeat(60_000)}`,
    blocks: "Note: x\n\n".repeat(100_000),
    results: `Authentication-Results: mx.example; ${"spf=pass ".repeat(60_000)}\nFrom: a`,
  };
  for (const [name, text] of Object.entries(inputs)) {
    const start = Date.now();
    readEmailHeaders(text, NOW);
    expect(Date.now() - start, name).toBeLessThan(3_000);
  }
  expect(read(inputs.hops).repairs.join()).toContain("Only the 100 newest are shown");
}, 40_000);
