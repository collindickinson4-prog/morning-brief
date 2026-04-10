require("dotenv").config();
const Anthropic = require("@anthropic-ai/sdk");
const twilio = require("twilio");

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
const twilioClient = twilio(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN);

const SYSTEM_PROMPT = `You are a sharp daily news assistant. Search the web and find TODAY's most important story in each of these 4 categories: AI Tools, Technology, Business & Markets, SaaS & Sales. Return ONLY valid JSON, no markdown, no backticks: {"categories":[{"id":"ai-tools","name":"AI Tools","headline":"headline","summary":"one sentence","why_it_matters":"one sentence","source_name":"name","source_url":"url"},{"id":"technology","name":"Technology","headline":"headline","summary":"one sentence","why_it_matters":"one sentence","source_name":"name","source_url":"url"},{"id":"business","name":"Business & Markets","headline":"headline","summary":"one sentence","why_it_matters":"one sentence","source_name":"name","source_url":"url"},{"id":"saas","name":"SaaS & Sales","headline":"headline","summary":"one sentence","why_it_matters":"one sentence","source_name":"name","source_url":"url"}]}`;

async function fetchBriefing() {
  const today = new Date().toLocaleDateString("en-US",{weekday:"long",year:"numeric",month:"long",day:"numeric"});
  let messages = [{role:"user",content:`Give me today's morning briefing. Today is ${today}.`}];
  for (let i = 0; i < 10; i++) {
    const response = await anthropic.messages.create({model:"claude-sonnet-4-20250514",max_tokens:3000,system:SYSTEM_PROMPT,tools:[{type:"web_search_20250305",name:"web_search"}],messages});
    if (response.stop_reason === "end_turn") {
      const textBlock = response.content.find(b => b.type === "text");
      if (textBlock) return JSON.parse(textBlock.text.replace(/```json|```/g,"").trim());
    }
    if (response.stop_reason === "tool_use") {
      messages.push({role:"assistant",content:response.content});
      const toolResults = response.content.filter(b => b.type === "tool_use").map(b => ({type:"tool_result",tool_use_id:b.id,content:"Search executed."}));
      messages.push({role:"user",content:toolResults});
    } else {
      const textBlock = response.content.find(b => b.type === "text");
      if (textBlock) return JSON.parse(textBlock.text.replace(/```json|```/g,"").trim());
      break;
    }
  }
  throw new Error("Failed to get briefing");
}

function formatSMS(data) {
  const today = new Date().toLocaleDateString("en-US",{month:"short",day:"numeric"});
  let sms = `MORNING BRIEF - ${today}\n----------------------\n\n`;
  for (const cat of data.categories) {
    sms += `[${cat.name.toUpperCase()}]\n${cat.headline}\n${cat.summary}\nWhy it matters: ${cat.why_it_matters}\n${cat.source_name}: ${cat.source_url}\n\n`;
  }
  if (sms.length > 1600) sms = sms.substring(0,1570) + "...[truncated]";
  return sms;
}

async function main() {
  console.log("Fetching briefing...");
  const data = await fetchBriefing();
  console.log("Done. Here is your briefing:\n");
  const sms = formatSMS(data);
  console.log(sms);
  if (process.env.SEND_SMS === "true") {
    const twilioClient2 = twilio(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN);
    await twilioClient2.messages.create({body:sms,from:process.env.TWILIO_PHONE_NUMBER,to:process.env.YOUR_PHONE_NUMBER});
    console.log("SMS sent.");
  }
}

main().catch(err => { console.error("Error:", err.message); process.exit(1); });
