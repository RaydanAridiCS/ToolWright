import { Database } from "lucide-react";
import { defineTool } from "../../define";

export default defineTool({
  slug: "sql-formatter",
  name: "SQL Formatter",
  tagline: "Beautify or minify SQL for PostgreSQL, MySQL and more.",
  description:
    "Format messy SQL into readable, consistently indented queries, or minify it for embedding. Supports PostgreSQL, MySQL, MariaDB, SQLite, SQL Server, Oracle, BigQuery and Snowflake. Runs in your browser; queries are never sent anywhere.",
  primaryKeyword: "sql formatter",
  seoTitle: "SQL Formatter: Beautify SQL for Any Database",
  seoDescription:
    "Format messy SQL into readable, indented queries or minify it. Supports PostgreSQL, MySQL, SQLite, SQL Server and more. Runs in your browser.",
  answer:
    "SQL Formatter formats messy SQL into readable, consistently indented queries, or minifies it for embedding. It supports PostgreSQL, MySQL, MariaDB, SQLite, SQL Server, Oracle, BigQuery and Snowflake, and your queries are never sent anywhere.",
  category: "developer",
  keywords: ["sql formatter", "sql beautifier", "format sql", "minify sql", "postgres formatter", "mysql formatter"],
  icon: Database,
  popular: true,
  goodToKnow: [
    { label: "Dialects", text: "Nine: Standard SQL, PostgreSQL, MySQL, MariaDB, SQLite, T-SQL, Oracle PL/SQL, BigQuery and Snowflake, formatted with sql-formatter 15.9.0." },
    { label: "Options", text: "Keywords in upper case (the default), lower case or as written. Indent with 2 spaces (the default), 4 spaces or a tab, and put one blank line between queries." },
    { label: "Input", text: "Paste SQL or open a .sql or .txt file of up to 20 MB. Minify takes all of it, and Format up to 3 MB at once." },
    { label: "Minify", text: "Minify removes -- and /* */ comments and collapses whitespace. It protects '...', \"...\" and `...` strings and does not check that the SQL is valid." },
    { label: "Errors", text: "If the SQL cannot be parsed, the tool shows Could not parse this SQL and the first line of the error." },
  ],
  uses: [
    "Make a long one-line query readable.",
    "Put keywords in upper case before a code review.",
    "Minify a query to a single line for a config file or log.",
    "Format a query for a specific database dialect.",
  ],
  howTo: ["Paste your SQL.", "Choose the dialect and the style options.", "Copy the formatted or minified SQL."],
  faq: [
    { question: "Which SQL dialects are supported?", answer: "PostgreSQL, MySQL, MariaDB, SQLite, SQL Server, Oracle, BigQuery and Snowflake." },
    { question: "Does formatting change what the query does?", answer: "No. Formatting only changes whitespace and keyword case, not the logic." },
    { question: "Are my queries uploaded?", answer: "No. Formatting runs in your browser." },
    { question: "Can I change keyword casing and indentation?", answer: "Yes. Choose uppercase, lowercase or keep keywords as typed, set indentation to 2 spaces, 4 spaces or tabs, or switch to minify to collapse whitespace." },
  ],
  nextStep: { slug: "text-diff", text: "Comparing two versions of a query? Use the Text Diff Checker." },
  related: ["graphql-formatter", "json-formatter", "text-diff", "string-escape", "test-data-generator"],
});
