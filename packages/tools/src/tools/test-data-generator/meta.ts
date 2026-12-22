import { TableProperties } from "lucide-react";
import { defineTool } from "../../define";

export default defineTool({
  slug: "test-data-generator",
  name: "Test Data Generator",
  tagline: "Make up to 100,000 rows of invented data as JSON, CSV or SQL.",
  description:
    "Fill a test database without copying real customers. Choose columns such as name, email, date, number or a list, or guess them from a JSON sample or a CREATE TABLE statement, and download the rows as JSON, CSV or SQL inserts. A seed gives the same rows again.",
  primaryKeyword: "test data generator",
  seoTitle: "Test Data Generator: JSON, CSV and SQL",
  seoDescription:
    "Generate up to 100,000 rows of test data as JSON, CSV or SQL inserts in your browser. Read a CREATE TABLE statement, and repeat rows with a seed.",
  answer:
    "This test data generator makes up to 100,000 rows of invented names, emails, phone numbers, dates, numbers and more, as JSON, CSV or SQL inserts for four kinds of database. The same seed gives the same rows again. Emails use example.com, and phone numbers come from a block reserved for fiction.",
  category: "generators",
  keywords: ["test data generator", "mock data generator", "fake data generator", "sql insert generator", "random csv generator", "dummy data generator"],
  icon: TableProperties,
  howTo: [
    "Name your columns and choose a type for each, or paste a JSON sample or a CREATE TABLE statement and let the page guess them.",
    "Set the number of rows and, if you like, a seed of your own.",
    "Choose JSON, CSV or SQL. For SQL, choose the database and the table.",
    "Look at the preview, then download the file. Copy the link to give someone the same rows.",
  ],
  faq: [
    {
      question: "Can an email or a phone number belong to a person?",
      answer:
        "No. Emails end with example.com, example.net or example.org, which are reserved for examples (RFC 2606). Phone numbers are North American ones from 555-0100 to 555-0199, a block reserved as fictitious, non-working numbers. Names and addresses are put together at random, so by chance one may exist.",
    },
    {
      question: "What is the seed for?",
      answer:
        "It makes the rows repeatable. The same columns, order and seed give the same rows, so a test that failed can be run again with the same data. If you ask for more rows, the first ones stay as they are. The link of this page holds the columns and the seed.",
    },
    {
      question: "Which databases does the SQL work with?",
      answer:
        "PostgreSQL, MySQL and MariaDB, SQLite, and SQL Server. Quotes, names of columns, yes and no, and dates are written the way each one wants them, with 500 rows in each INSERT. The table has to exist already. For MySQL, backslashes are doubled, which is right unless the server runs with NO_BACKSLASH_ESCAPES.",
    },
    {
      question: "Can I use the UUIDs or texts as keys or passwords?",
      answer: "No. Whoever knows the seed can make every value again, so nothing here is secret. For a password use the Password Generator, and for real IDs the UUID generator.",
    },
    {
      question: "What happens to the sample I paste?",
      answer:
        "It is read in this page and not uploaded, and it does not go into the link. The names of the columns, the smallest and largest numbers and dates, and short values that repeat, such as open and paid, become settings. Look them over before you share the link.",
    },
    {
      question: "Can columns depend on each other?",
      answer: "Only the name and the email of a row belong together. Everything else is random, so an order can be older than its customer. References between two tables are not made for you. A number column from 1 to the size of the other table does the job.",
    },
  ],
  nextStep: { slug: "csv-viewer", text: "Look at the CSV file, sort it and filter it." },
  related: ["unique-id-generator", "csv-viewer", "sql-formatter", "json-formatter", "lorem-ipsum"],
});
