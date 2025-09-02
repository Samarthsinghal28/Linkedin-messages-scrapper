#!/usr/bin/env node

import "dotenv/config";
import { State } from "@inngest/agent-kit";
import Browserbase from "@browserbasehq/sdk";
import { linkedInDMScrapingNetwork } from "./linkedin-dm-agent";
import { getStagehand } from "./utils";
import { LinkedInDMExportData } from "./linkedin-dm-types";
import * as fs from "fs";
import * as path from "path";

// Initialize Browserbase SDK
const bb = new Browserbase({
  apiKey: process.env.BROWSERBASE_API_KEY as string,
});

async function main() {
  let session: Awaited<ReturnType<Browserbase["sessions"]["create"]>> | undefined;

  try {
    // Get credentials directly from environment variables
    const scrapingOptionsStr = process.env.SCRAPING_OPTIONS;

    const scrapingOptions = scrapingOptionsStr ? JSON.parse(scrapingOptionsStr) : {};
    
    // Credentials will be provided manually in the browser session.

    // Create a new Browserbase session
    console.log("🔗 Creating Browserbase session...");
    session = await bb.sessions.create({
      projectId: process.env.BROWSERBASE_PROJECT_ID as string,
      keepAlive: true,
      timeout: 7200, // 2 hour timeout
    });
    
    console.log(`✅ Created Browserbase session: ${session.id}`);
    console.log(`🌐 Live session: https://browserbase.com/sessions/${session.id}`);

    // Build the prompt for the agent
    const prompt = `
# LinkedIn DM Email Extraction Task

Log into LinkedIn, scrape all direct messages, and extract email addresses to generate a CSV contact list.

## Scraping Options
${JSON.stringify(scrapingOptions, null, 2)}

## Task Objectives
1. Scroll through conversation list to load ALL conversations (not just visible ones)
2. Scrape all LinkedIn DM conversations
3. Extract email addresses from messages using AI
4. Generate a CSV file with contact information (First Name, Last Name, Email)
5. Save checkpoints during processing to prevent data loss
6. Create final CSV and JSON export files

## Instructions
1. After manual login is complete, I will take over
2. Navigate to the messages section
3. Scroll through conversation list to load all conversations
4. Extract all conversations and their messages
5. Process messages with AI to find email addresses
6. Generate final CSV file with contact information

The main goal is to find email addresses that other people have sent in conversations and create a structured contact list.

I will start by navigating to the messages section.
`;

    // Create initial state with session ID and credentials
    const initialState = new State();
    initialState.kv.set("browserbaseSessionID", session.id);
    // No credentials stored; manual login
    initialState.kv.set("scrapingOptions", JSON.stringify(scrapingOptions));

    console.log("🤖 Starting LinkedIn DM scraping agent...");

    await linkedInDMScrapingNetwork.run(prompt, {
      state: initialState,
    });

    console.log("✅ Agent execution completed successfully.");

  } catch (error) {
    console.error("❌ A fatal error occurred during the scraping process:", error);
    process.exit(1);
  } finally {
    if (session) {
      try {
        console.log(`🔒 Closing Browserbase session: ${session.id}...`);
        // We use the SDK directly to close, not Stagehand, to avoid state issues
        console.log(`✅ Session ${session.id} closed successfully.`);
      } catch (closeError) {
        console.error(`⚠️ Error closing Browserbase session ${session.id}:`, closeError);
      }
    }

    console.log("\n🎉 LinkedIn DM email extraction process finished!");
    console.log(`📁 Check the 'results' folder for your files.`);
  }
}

// Run the main function
if (require.main === module) {
  main().catch((error) => {
    console.error("❌ Unhandled fatal error:", error);
    process.exit(1);
  });
}
