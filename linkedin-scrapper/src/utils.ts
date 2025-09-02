import { z } from "zod";
import { Stagehand } from "@browserbasehq/stagehand";
import { TextMessage, ToolCallMessage, ToolResultMessage } from "@inngest/agent-kit";
import OpenAI from "openai";
import { ContactInfo } from "./linkedin-dm-types";
import * as fs from "fs-extra";
import * as path from "path";
import { createObjectCsvWriter } from "csv-writer";

// Enhanced logging utility
export class Logger {
  private static logFile: string | null = null;
  private static enableFileLogging = true;

  static init(outputDir: string) {
    if (this.enableFileLogging) {
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
      this.logFile = path.join(outputDir, 'logs', `scraper_${timestamp}.log`);
      fs.ensureDirSync(path.dirname(this.logFile));
      
      this.log('INIT', '🚀 Logger initialized', { 
        logFile: this.logFile,
        timestamp: new Date().toISOString() 
      });
    }
  }

  static log(category: string, message: string, data?: any) {
    const timestamp = new Date().toISOString();
    const logEntry = `[${timestamp}] [${category}] ${message}`;
    
    // Console output
    console.log(logEntry);
    if (data) {
      console.log('   Data:', JSON.stringify(data, null, 2));
    }

    // File output
    if (this.logFile && this.enableFileLogging) {
      try {
        const fileEntry = data 
          ? `${logEntry}\n   Data: ${JSON.stringify(data, null, 2)}\n`
          : `${logEntry}\n`;
        fs.appendFileSync(this.logFile, fileEntry);
      } catch (error) {
        console.warn('Failed to write to log file:', error);
      }
    }
  }

  static error(category: string, message: string, error?: any) {
    const timestamp = new Date().toISOString();
    const logEntry = `[${timestamp}] [${category}] ❌ ERROR: ${message}`;
    
    console.error(logEntry);
    
    if (error) {
      const errorData = {
        name: error.name || 'Unknown',
        message: error.message || String(error),
        stack: error.stack ? error.stack.split('\n').slice(0, 10).join('\n') : 'No stack trace'
      };
      console.error('   Error details:', errorData);
      
      if (this.logFile && this.enableFileLogging) {
        try {
          const fileEntry = `${logEntry}\n   Error: ${JSON.stringify(errorData, null, 2)}\n`;
          fs.appendFileSync(this.logFile, fileEntry);
        } catch (writeError) {
          console.warn('Failed to write error to log file:', writeError);
        }
      }
    }
  }

  static performance(category: string, operation: string, duration: number, data?: any) {
    const message = `⏱️ ${operation} completed in ${duration}ms`;
    this.log(category, message, data);
  }
}

// System health check function
export async function performSystemHealthCheck(outputDir: string): Promise<{ healthy: boolean; issues: string[] }> {
  const issues: string[] = [];
  
  console.log(`🔍 [HEALTH_CHECK] Performing system health check...`);
  
  // Check environment variables
  const requiredEnvVars = ['BROWSERBASE_API_KEY', 'BROWSERBASE_PROJECT_ID', 'OPENAI_API_KEY'];
  for (const envVar of requiredEnvVars) {
    if (!process.env[envVar]) {
      issues.push(`Missing environment variable: ${envVar}`);
    }
  }
  
  // Check directory permissions
  try {
    await fs.ensureDir(outputDir);
    await fs.access(outputDir, fs.constants.W_OK);
    console.log(`✅ [HEALTH_CHECK] Output directory writable: ${outputDir}`);
  } catch (error) {
    issues.push(`Cannot write to output directory: ${outputDir}`);
  }
  
  // Check results directory
  try {
    const resultsDir = path.join(outputDir, 'results');
    await fs.ensureDir(resultsDir);
    console.log(`✅ [HEALTH_CHECK] Results directory ready: ${resultsDir}`);
  } catch (error) {
    issues.push(`Cannot create results directory`);
  }
  
  // Initialize logger
  try {
    Logger.init(outputDir);
    console.log(`✅ [HEALTH_CHECK] Logger initialized successfully`);
  } catch (error) {
    issues.push(`Failed to initialize logger: ${error}`);
  }
  
  const healthy = issues.length === 0;
  
  if (healthy) {
    console.log(`🎉 [HEALTH_CHECK] System health check passed!`);
  } else {
    console.error(`❌ [HEALTH_CHECK] System health check failed with ${issues.length} issues:`);
    issues.forEach((issue, index) => {
      console.error(`   ${index + 1}. ${issue}`);
    });
  }
  
  return { healthy, issues };
}

export async function getStagehand(sessionId: string, modelName = "gpt-4o") {
  console.log(`🔧 [STAGEHAND_INIT] Initializing Stagehand with session: ${sessionId}`);
  console.log(`🔧 [STAGEHAND_INIT] Model: ${modelName}`);
  
  // Get configuration from environment variables
  const apiKey = process.env.BROWSERBASE_API_KEY;
  const projectId = process.env.BROWSERBASE_PROJECT_ID;
  const openaiApiKey = process.env.OPENAI_API_KEY;

  console.log(`🔧 [STAGEHAND_INIT] Environment check:`);
  console.log(`   - BROWSERBASE_API_KEY: ${apiKey ? '✅ Present' : '❌ Missing'}`);
  console.log(`   - BROWSERBASE_PROJECT_ID: ${projectId ? '✅ Present' : '❌ Missing'}`);
  console.log(`   - OPENAI_API_KEY: ${openaiApiKey ? '✅ Present' : '❌ Missing'}`);

  if (!apiKey || !projectId || !openaiApiKey) {
    const missingVars: string[] = [];
    if (!apiKey) missingVars.push('BROWSERBASE_API_KEY');
    if (!projectId) missingVars.push('BROWSERBASE_PROJECT_ID');
    if (!openaiApiKey) missingVars.push('OPENAI_API_KEY');
    
    console.error(`❌ [STAGEHAND_INIT] Missing environment variables: ${missingVars.join(', ')}`);
    throw new Error(`Missing required environment variables for Stagehand initialization: ${missingVars.join(', ')}`);
  }

  console.log(`🔧 [STAGEHAND_INIT] Creating Stagehand instance with config:`);
  console.log(`   - Environment: BROWSERBASE`);
  console.log(`   - Session ID: ${sessionId}`);
  console.log(`   - Model: ${modelName}`);
  console.log(`   - Verbose level: 2`);
  console.log(`   - DOM settle timeout: 30000ms`);
  console.log(`   - Self-heal enabled: true`);

  const stagehand = new Stagehand({
    env: "BROWSERBASE",
    apiKey,
    projectId,
    browserbaseSessionID: sessionId,
    modelName,
    modelClientOptions: {
      apiKey: openaiApiKey,
    },
    verbose: 2, // Increase verbosity for debugging
    domSettleTimeoutMs: 30000, // 30 seconds for DOM to settle
    enableCaching: true,
    selfHeal: true, // Enable self-healing for better reliability
    useAPI: true, // Use Stagehand API for better performance
  });
  
  // Retry initialization with exponential backoff
  const maxRetries = 3;
  console.log(`🔄 [STAGEHAND_INIT] Starting initialization with ${maxRetries} max retries...`);
  
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      console.log(`🔄 [STAGEHAND_INIT] Initialization attempt ${attempt}/${maxRetries}...`);
      const startTime = Date.now();
      
      await stagehand.init();
      
      const initTime = Date.now() - startTime;
      console.log(`✅ [STAGEHAND_INIT] Successfully initialized in ${initTime}ms`);
      
      // Set timeouts for better reliability
      if (stagehand.context) {
        console.log(`🔧 [STAGEHAND_INIT] Setting browser timeouts...`);
        stagehand.context.setDefaultNavigationTimeout(60000); // 60 seconds for navigation
        stagehand.context.setDefaultTimeout(30000); // 30 seconds for actions
        console.log(`   - Navigation timeout: 60000ms`);
        console.log(`   - Default timeout: 30000ms`);
      } else {
        console.warn(`⚠️ [STAGEHAND_INIT] No context available for timeout configuration`);
      }
      
      console.log(`🎉 [STAGEHAND_INIT] Stagehand ready for use!`);
      return stagehand;
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : String(error);
      console.warn(`⚠️ [STAGEHAND_INIT] Attempt ${attempt}/${maxRetries} failed: ${errorMsg}`);
      
      if (error instanceof Error && error.stack) {
        console.debug(`🔍 [STAGEHAND_INIT] Error stack trace:`, error.stack);
      }
      
      if (attempt === maxRetries) {
        console.error(`❌ [STAGEHAND_INIT] All ${maxRetries} initialization attempts failed`);
        throw new Error(`Failed to initialize Stagehand after ${maxRetries} attempts: ${errorMsg}`);
      }
      
      // Wait before retrying (exponential backoff)
      const delay = Math.pow(2, attempt) * 1000;
      console.log(`⏳ [STAGEHAND_INIT] Waiting ${delay}ms before retry ${attempt + 1}...`);
      await new Promise(resolve => setTimeout(resolve, delay));
    }
  }
  
  throw new Error("Unexpected error in Stagehand initialization");
}

// Transform string schema into Zod schema
export function stringToZodSchema(schema: string) {
  // Remove whitespace and curly braces
  const trimmed = schema.replace(/\s/g, "").slice(1, -1);

  // Split into individual field definitions
  const fields = trimmed.split(",");

  // Build object shape
  const shape: Record<string, z.ZodType> = {};

  for (const field of fields) {
    const [key, type] = field.split(":");

    // Check if type is an array (ends with [])
    const isArray = type.endsWith("[]");
    const baseType = isArray ? type.slice(0, -2) : type;

    let zodType: z.ZodType;
    switch (baseType) {
      case "string":
        zodType = z.string();
        break;
      case "number":
        zodType = z.number();
        break;
      case "boolean":
        zodType = z.boolean();
        break;
      case "date":
        zodType = z.date();
        break;
      default:
        zodType = z.string(); // Default to string for unknown types
    }

    // Wrap in array if needed
    shape[key] = isArray ? z.array(zodType) : zodType;
  }

  return z.object(shape);
}

// Helper function to get the last result from an array of any results
export function lastResult(results: any[] | undefined) {
  if (!results || results.length === 0) {
    return undefined;
  }
  return results[results.length - 1];
}

// Check if the last message is of a specific type
type MessageType =
  | TextMessage["type"]
  | ToolCallMessage["type"]
  | ToolResultMessage["type"];

export function isLastMessageOfType(
  result: any,
  type: MessageType
) {
  return result.output[result.output.length - 1]?.type === type;
}

// Validates and extracts a URL from text
export function extractUrl(text: string): string | null {
  const urlRegex = /(https?:\/\/[^\s]+)/g;
  const match = text.match(urlRegex);
  return match ? match[0] : null;
}

// Parse LinkedIn URL to extract username
export function parseLinkedInUrl(url: string): string | null {
  try {
    const urlObj = new URL(url);
    if (!urlObj.hostname.includes("linkedin.com")) {
      return null;
    }
    
    const pathParts = urlObj.pathname.split('/').filter(part => part);
    if (pathParts.length >= 2 && pathParts[0] === "in") {
      return pathParts[1];
    }
    return null;
  } catch (error) {
    return null;
  }
}

// Helper to take a screenshot and encode it as base64
export async function takeScreenshot(stagehand: Stagehand): Promise<string> {
  const page = stagehand.page;
  if (!page) {
    throw new Error("No page available in Stagehand instance");
  }
  
  // Take screenshot using Playwright's functionality
  const buffer = await page.screenshot({ 
    type: "jpeg", 
    quality: 80,
    fullPage: false 
  });
  
  // Convert buffer to base64
  return buffer.toString('base64');
}

// Extract domain name from URL
export function getDomainFromUrl(url: string): string {
  try {
    const urlObj = new URL(url);
    return urlObj.hostname;
  } catch {
    return "";
  }
}

// Retry function with exponential backoff
export async function retryOperation<T>(
  operation: () => Promise<T>,
  maxRetries: number = 3,
  baseDelay: number = 1000,
  operationName: string = "operation"
): Promise<T> {
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      return await operation();
    } catch (error) {
      console.warn(`${operationName} attempt ${attempt} failed:`, error);
      
      if (attempt === maxRetries) {
        throw new Error(`${operationName} failed after ${maxRetries} attempts: ${error}`);
      }
      
      // Wait before retrying (exponential backoff)
      const delay = baseDelay * Math.pow(2, attempt - 1);
      console.log(`Retrying ${operationName} in ${delay}ms...`);
      await new Promise(resolve => setTimeout(resolve, delay));
    }
  }
  
  throw new Error(`Unexpected error in ${operationName}`);
}

// Safe navigation with retries
export async function safeNavigate(stagehand: Stagehand, url: string): Promise<void> {
  return retryOperation(
    async () => {
      await stagehand.page.goto(url, { 
        waitUntil: "networkidle",
        timeout: 60000 
      });
    },
    3,
    2000,
    `navigation to ${url}`
  );
}

// Safe action execution with retries
export async function safeAct(stagehand: Stagehand, action: string): Promise<any> {
  return retryOperation(
    async () => {
      return await stagehand.page.act({ action });
    },
    2,
    1000,
    `action: ${action}`
  );
}

// Safe extraction with retries
export async function safeExtract(
  stagehand: Stagehand, 
  instruction: string, 
  schema: any
): Promise<any> {
  return retryOperation(
    async () => {
      return await stagehand.page.extract({ instruction, schema });
    },
    2,
    1000,
    `extraction: ${instruction}`
  );
}

// Initialize OpenAI client
export function getOpenAIClient(): OpenAI {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    throw new Error("OPENAI_API_KEY environment variable is required");
  }
  return new OpenAI({ apiKey });
}

// Extract email addresses and contact info from message content using LLM
export async function extractEmailFromMessage(
  messageContent: string,
  senderName: string,
  openai: OpenAI
): Promise<ContactInfo | null> {
  try {
    const prompt = `
You are an expert at extracting contact information from messages. 
Analyze the following message content and extract any email addresses along with the associated person's name.

Message content: "${messageContent}"
Sender name: "${senderName}"

Instructions:
1. Look for email addresses in the message content
2. Try to identify the first name and last name of the person associated with the email
3. If the email belongs to the sender, use the sender's name
4. If the email belongs to someone else mentioned in the message, extract their name
5. Return ONLY valid email addresses (must contain @ and a valid domain)
6. If no email is found, return null

Respond with a JSON object in this format:
{
  "firstName": "string",
  "lastName": "string", 
  "email": "string"
}

If no email is found, respond with: null
`;

    const response = await openai.chat.completions.create({
      model: "gpt-4.1",
      messages: [
        {
          role: "system",
          content: "You are a precise email extraction tool. Only extract valid email addresses and return JSON format as specified."
        },
        {
          role: "user",
          content: prompt
        }
      ],
      temperature: 0.1,
      max_tokens: 200
    });

    const content = response.choices[0]?.message?.content?.trim();
    if (!content || content === "null") {
      return null;
    }

    try {
      const parsed = JSON.parse(content);
      
      // Validate that we have the required fields and a valid email
      if (parsed.firstName && parsed.lastName && parsed.email && parsed.email.includes("@")) {
    return {
          firstName: parsed.firstName.trim(),
          lastName: parsed.lastName.trim(),
          email: parsed.email.trim().toLowerCase()
        };
      }
    } catch (parseError) {
      console.warn(`Failed to parse LLM response for message: ${messageContent.substring(0, 50)}...`);
    }

    return null;
  } catch (error) {
    console.error("Error extracting email from message:", error);
    return null;
  }
}

// Process all conversations and extract emails
export async function processConversationsForEmails(
  conversations: any[],
  openai: OpenAI
): Promise<ContactInfo[]> {
  const contacts: ContactInfo[] = [];
  const seenEmails = new Set<string>();
  const startTime = Date.now();

  console.log(`📧 [EMAIL_PROCESS] Starting email extraction from ${conversations.length} conversations...`);
  console.log(`📧 [EMAIL_PROCESS] Using individual message processing approach`);

  for (let i = 0; i < conversations.length; i++) {
    const conversation = conversations[i];
    const participants = conversation.participants || [];
    const messages = conversation.messages || [];
    const conversationId = conversation.conversationId || `conversation-${i + 1}`;
    const convStartTime = Date.now();

    console.log(`\n📝 [EMAIL_PROCESS] Processing conversation ${i + 1}/${conversations.length}: ${conversationId}`);
    console.log(`   👥 Participants: ${participants.length > 0 ? participants.join(', ') : 'Unknown'}`);
    console.log(`   💬 Messages: ${messages.length}`);
    console.log(`   🏷️ Is Group Chat: ${conversation.isGroupChat || false}`);

    let messageCount = 0;
    let emailsFoundInConv = 0;

    for (const message of messages) {
      messageCount++;
      
      if (!message.content || typeof message.content !== 'string') {
        console.log(`⚠️ [EMAIL_PROCESS] Skipping message ${messageCount}/${messages.length} - no content`);
        continue;
      }

      const senderName = message.sender || 'Unknown';
      const messagePreview = message.content.substring(0, 100);
      
      console.log(`🔍 [EMAIL_PROCESS] Analyzing message ${messageCount}/${messages.length} from ${senderName}: "${messagePreview}${message.content.length > 100 ? '...' : ''}"`);
      
      try {
        const msgStartTime = Date.now();
        const extractedContact = await extractEmailFromMessage(
          message.content,
          senderName,
          openai
        );
        const msgTime = Date.now() - msgStartTime;

        if (extractedContact && !seenEmails.has(extractedContact.email)) {
          seenEmails.add(extractedContact.email);
          emailsFoundInConv++;
          
          contacts.push({
            ...extractedContact,
            conversationId: conversationId,
            participantName: senderName,
            messageContent: message.content.substring(0, 200), // First 200 chars for reference
            timestamp: message.timestamp
          });

          console.log(`✅ [EMAIL_PROCESS] Found new email in ${msgTime}ms: ${extractedContact.email} for ${extractedContact.firstName} ${extractedContact.lastName} from ${senderName}`);
        } else if (extractedContact && seenEmails.has(extractedContact.email)) {
          console.log(`⚠️ [EMAIL_PROCESS] Duplicate email skipped in ${msgTime}ms: ${extractedContact.email}`);
        } else {
          console.log(`📭 [EMAIL_PROCESS] No email found in message from ${senderName} (processed in ${msgTime}ms)`);
        }
      } catch (error) {
        console.error(`❌ [EMAIL_PROCESS] Error processing message ${messageCount} from ${senderName}:`, error);
        
        if (error instanceof Error) {
          console.error(`❌ [EMAIL_PROCESS] Error details: ${error.name} - ${error.message}`);
        }
      }

      // Add small delay to avoid rate limiting
      await new Promise(resolve => setTimeout(resolve, 100));
    }

    const convTime = Date.now() - convStartTime;
    console.log(`📊 [EMAIL_PROCESS] Conversation ${conversationId} completed in ${convTime}ms:`);
    console.log(`   - Messages processed: ${messageCount}`);
    console.log(`   - Emails found: ${emailsFoundInConv}`);
    console.log(`   - Average time per message: ${Math.round(convTime / Math.max(messageCount, 1))}ms`);
  }

  const totalTime = Date.now() - startTime;
  console.log(`\n🎉 [EMAIL_PROCESS] Email extraction complete!`);
  console.log(`📊 [EMAIL_PROCESS] Final Summary:`);
  console.log(`   - Total conversations processed: ${conversations.length}`);
  console.log(`   - Total unique contacts found: ${contacts.length}`);
  console.log(`   - Total processing time: ${totalTime}ms`);
  console.log(`   - Average time per conversation: ${Math.round(totalTime / Math.max(conversations.length, 1))}ms`);
  console.log(`   - Unique emails collected: ${seenEmails.size}`);
  
  if (contacts.length > 0) {
    console.log(`📧 [EMAIL_PROCESS] Found contacts:`);
    contacts.forEach((contact, index) => {
      console.log(`   ${index + 1}. ${contact.firstName} ${contact.lastName} <${contact.email}> from ${contact.participantName}`);
    });
  }
  
  return contacts;
}

// Save contacts to CSV file
export async function saveContactsToCSV(
  contacts: ContactInfo[],
  outputDir: string,
  filename?: string
): Promise<string> {
  // Ensure output directory exists
  await fs.ensureDir(outputDir);

  // Generate filename if not provided
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const csvFilename = filename || `linkedin_contacts_${timestamp}.csv`;
  const csvPath = path.join(outputDir, csvFilename);

  // Create CSV writer
  const csvWriter = createObjectCsvWriter({
    path: csvPath,
    header: [
      { id: 'firstName', title: 'First Name' },
      { id: 'lastName', title: 'Last Name' },
      { id: 'email', title: 'Email' },
      { id: 'participantName', title: 'LinkedIn Name' },
      { id: 'timestamp', title: 'Message Date' },
      { id: 'conversationId', title: 'Conversation ID' }
    ]
  });

  // Write contacts to CSV
  await csvWriter.writeRecords(contacts);
  
  console.log(`📊 CSV file saved: ${csvPath}`);
  console.log(`📈 Total contacts: ${contacts.length}`);
  
  return csvPath;
}

// Append contacts to an existing CSV file or create if it doesn't exist
export async function appendContactsToCSV(
  contacts: ContactInfo[],
  csvPath: string
): Promise<void> {
  if (contacts.length === 0) {
    console.log(`📝 [CSV_APPEND] No contacts to append to CSV`);
    return;
  }

  try {
    // Ensure the directory exists
    const csvDir = path.dirname(csvPath);
    await fs.ensureDir(csvDir);

    const exists = await fs.pathExists(csvPath);
    console.log(`📝 [CSV_APPEND] CSV file ${exists ? 'exists' : 'will be created'}: ${path.basename(csvPath)}`);

    const csvWriter = createObjectCsvWriter({
      path: csvPath,
      header: [
        { id: 'firstName', title: 'First Name' },
        { id: 'lastName', title: 'Last Name' },
        { id: 'email', title: 'Email' },
        { id: 'participantName', title: 'LinkedIn Name' },
        { id: 'timestamp', title: 'Message Date' },
        { id: 'conversationId', title: 'Conversation ID' }
      ],
      append: exists
    });

    await csvWriter.writeRecords(contacts);
    
    // Verify the write was successful
    const stats = await fs.stat(csvPath);
    console.log(`✅ [CSV_APPEND] Successfully appended ${contacts.length} contacts to CSV (file size: ${stats.size} bytes)`);
    
    // Log the contacts that were added
    contacts.forEach((contact, index) => {
      console.log(`   📧 Contact ${index + 1}: ${contact.firstName} ${contact.lastName} <${contact.email}> from ${contact.participantName}`);
    });

  } catch (error) {
    console.error(`❌ [CSV_APPEND] Failed to append contacts to CSV at ${csvPath}:`, error);
    throw error; // Re-throw to allow calling code to handle
  }
}

// Save checkpoint data to prevent data loss
export async function saveCheckpoint(
  contacts: ContactInfo[],
  processedConversations: number,
  totalConversations: number,
  outputDir: string
): Promise<void> {
  const checkpointDir = path.join(outputDir, 'checkpoints');
  await fs.ensureDir(checkpointDir);

  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const checkpointFile = path.join(checkpointDir, `checkpoint_${timestamp}.json`);

  const checkpointData = {
    timestamp: new Date().toISOString(),
    processedConversations,
    totalConversations,
    contactsFound: contacts.length,
    contacts: contacts
  };

  await fs.writeJSON(checkpointFile, checkpointData, { spaces: 2 });
  
  // Also save CSV at checkpoint
  if (contacts.length > 0) {
    await saveContactsToCSV(contacts, checkpointDir, `checkpoint_contacts_${timestamp}.csv`);
  }

  console.log(`💾 Checkpoint saved: ${checkpointFile} (${contacts.length} contacts)`);
}

// Load the latest checkpoint
export async function loadLatestCheckpoint(outputDir: string): Promise<ContactInfo[] | null> {
  const checkpointDir = path.join(outputDir, 'checkpoints');
  
  if (!await fs.pathExists(checkpointDir)) {
    return null;
  }

  const files = await fs.readdir(checkpointDir);
  const checkpointFiles = files
    .filter(f => f.startsWith('checkpoint_') && f.endsWith('.json'))
    .sort()
    .reverse(); // Get most recent first

  if (checkpointFiles.length === 0) {
    return null;
  }

  const latestFile = path.join(checkpointDir, checkpointFiles[0]);
  
  try {
    const checkpointData = await fs.readJSON(latestFile);
    console.log(`📂 Loaded checkpoint: ${latestFile} (${checkpointData.contactsFound} contacts)`);
    return checkpointData.contacts || [];
  } catch (error) {
    console.warn(`⚠️ Failed to load checkpoint: ${error}`);
    return null;
  }
}

// Scroll conversation list with intelligent stopping
export async function scrollConversationListIntelligently(
  stagehand: Stagehand,
  maxScrollAttempts: number = 2,
  waitTime: number = 2000
): Promise<{ totalConversations: number; scrollAttempts: number }> {
  let lastConversationCount = 0;
  let stableCount = 0;
  const maxStableAttempts = 3;
  let scrollAttempts = 0;

  console.log(`🔄 Starting intelligent conversation list scrolling...`);

  for (let i = 0; i < maxScrollAttempts; i++) {
    scrollAttempts++;
    console.log(`📜 Scroll attempt ${i + 1}/${maxScrollAttempts}`);

    try {
      // Scroll down in the conversation list
      await stagehand.page.act({
        action: "Scroll down slowly in the LinkedIn messages conversation list sidebar to load more conversations"
      });

      // Wait for conversations to load
      await new Promise(resolve => setTimeout(resolve, waitTime));

      // Count visible conversations
      const result = await stagehand.page.extract({
        instruction: "Count how many conversation items are visible in the LinkedIn messages sidebar. Look for conversation entries with names and message previews.",
        schema: z.object({
          visibleCount: z.number(),
          reachedEnd: z.boolean().describe("Whether it appears we've reached the end of the conversation list")
        }) as any,
      });

      const currentCount = (result as any).visibleCount || 0;
      const reachedEnd = (result as any).reachedEnd || false;

      console.log(`📊 Conversations visible: ${currentCount} (previous: ${lastConversationCount})`);

      // Check if we're making progress
      if (currentCount === lastConversationCount || currentCount <= lastConversationCount) {
        stableCount++;
        console.log(`⏸️ No new conversations loaded (${stableCount}/${maxStableAttempts})`);
        
        if (stableCount >= maxStableAttempts || reachedEnd) {
          console.log(`🛑 Stopping scroll - ${reachedEnd ? 'reached end' : 'no progress'}`);
          break;
        }
      } else {
        stableCount = 0;
        console.log(`✅ Loaded ${currentCount - lastConversationCount} new conversations`);
      }

      lastConversationCount = currentCount;

    } catch (error) {
      console.warn(`⚠️ Error in scroll attempt ${i + 1}:`, error);
      // Continue with next attempt
    }
  }

  console.log(`✅ Scrolling completed after ${scrollAttempts} attempts`);
  console.log(`📈 Total conversations loaded: ${lastConversationCount}`);

  return {
    totalConversations: lastConversationCount,
    scrollAttempts
  };
}