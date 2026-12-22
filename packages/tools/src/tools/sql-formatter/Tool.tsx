"use client";

import { TransformTool } from "@toolwright/ui";
import { SQL_DIALECTS } from "@toolwright/core/sql";
import { inBackground } from "../../shared/text-work-client";
import { useTextHandoff } from "../../shared/use-text-handoff";
import { transform } from "./work";

export default function Tool() {
  const carried = useTextHandoff("sql-formatter");
  return (
    <TransformTool
      initialInput={carried?.text}
      acceptFile=".sql,.txt"
      inputLabel="SQL"
      outputLabel="Formatted SQL"
      outputFilename="query.sql"
      sample={"select u.id,u.name,count(o.id) as orders from users u left join orders o on o.user_id=u.id where u.active = true and o.created_at > '2026-01-01' group by u.id,u.name having count(o.id)>2 order by orders desc limit 10;"}
      rows={14}
      options={[
        { type: "select", key: "action", label: "Action", default: "format", options: [{ value: "format", label: "Format" }, { value: "minify", label: "Minify" }] },
        { type: "select", key: "language", label: "Dialect", default: "sql", options: SQL_DIALECTS.map((d) => ({ value: d.value, label: d.label })) },
        { type: "select", key: "keywordCase", label: "Keywords", default: "upper", options: [{ value: "upper", label: "UPPER CASE" }, { value: "lower", label: "lower case" }, { value: "preserve", label: "Keep as typed" }] },
        { type: "select", key: "indent", label: "Indent", default: "2", options: [{ value: "2", label: "2 spaces" }, { value: "4", label: "4 spaces" }, { value: "tab", label: "Tab" }] },
      ]}
      transform={transform}
      background={inBackground("sql-formatter", { transform })}
      maxFileMB={20}
    />
  );
}
