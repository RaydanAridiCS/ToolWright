import { CalendarDays } from "lucide-react";
import { defineTool } from "../../define";

export default defineTool({
  slug: "date-calculator",
  name: "Date Calculator",
  tagline: "Days between dates, add or subtract time, age and business days.",
  description: "Find the exact difference between two dates in years, months and days, add or subtract time from a date, calculate someone's age and next birthday, and count business days. All in your browser.",
  primaryKeyword: "date calculator",
  seoTitle: "Date Calculator: Days Between Dates, Age",
  seoDescription:
    "Find the days between two dates, add or subtract time from a date, work out an age and count business days. Free, runs in your browser.",
  answer:
    "Date Calculator finds the exact gap between two dates in years, months and days, adds or subtracts time from a date, works out an age and next birthday, and counts business days. It all runs in your browser.",
  category: "calculators",
  keywords: ["date calculator", "days between dates", "add days to date", "age calculator", "business days", "date difference"],
  icon: CalendarDays,
  popular: true,
  goodToKnow: [
    { label: "Modes", text: "Four modes: the difference between two dates, adding or subtracting years, months and days, age, and business days." },
    { label: "Business days", text: "Counts Monday to Friday, including the start date and excluding the end date. Public holidays are not considered." },
    { label: "Month ends", text: "Month ends clamp, so 31 January plus one month gives the last day of February." },
    { label: "Time basis", text: "All dates are calculated in UTC at midnight, so daylight saving does not change a result. Age uses today's UTC date, which can differ from your local date near midnight." },
  ],
  uses: [
    "Count the days left until a deadline.",
    "Find the date 90 days after an invoice date.",
    "Count working days between two dates.",
    "Work out someone's age and the days to their next birthday.",
  ],
  howTo: ["Pick what you need: the difference between dates, adding time, an age or business days.", "Enter your dates or amounts.", "Read the result and copy it."],
  faq: [
    { question: "How many days are there between two dates?", answer: "Enter the start and end date and the tool shows the difference in days, and also in years, months and days." },
    { question: "Can it count business days?", answer: "Yes. It can count weekdays between two dates. It does not know public holidays, so subtract those yourself." },
    { question: "Is my data uploaded?", answer: "No. Dates are calculated in your browser and are not sent anywhere." },
    { question: "Does the difference include the end date?", answer: "Both the date difference and business-days modes count from the start date up to, but not including, the end date." },
  ],
  nextStep: { slug: "time-zone-converter", text: "Working across countries? Convert a date and time between time zones." },
  related: ["timestamp-converter", "time-zone-converter", "cron-explainer", "meeting-planner"],
});
