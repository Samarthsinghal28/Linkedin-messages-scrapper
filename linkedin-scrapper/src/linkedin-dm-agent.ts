import { createAgent, createNetwork, createTool, openai } from "@inngest/agent-kit";
import { z } from "zod";
import { 
  getStagehand, 
  takeScreenshot, 
  getOpenAIClient, 
  processConversationsForEmails, 
  saveContactsToCSV, 
  appendContactsToCSV,
  saveCheckpoint, 
  loadLatestCheckpoint,
  Logger,
  performSystemHealthCheck
} from "./utils";
import { ContactInfo, EmailExtractionResult } from "./linkedin-dm-types";
// No longer need readline
// import * as readline from 'readline';
import * as fs from "fs";
import * as path from "path";
import { createObjectCsvWriter } from "csv-writer";

// NOTE: Commented out unused schema - only keeping what's actually used
// export const LinkedInDMSchema = z.object({
//   conversations: z.array(z.object({
//     conversationId: z.string(),
//     participants: z.array(z.object({
//       name: z.string(),
//       profileUrl: z.string().optional(),
//       profilePicture: z.string().optional(),
//     })),
//     isGroupChat: z.boolean(),
//     lastMessageTime: z.string(),
//     messageCount: z.number(),
//     messages: z.array(z.object({
//       messageId: z.string(),
//       sender: z.string(),
//       timestamp: z.string(),
//       content: z.string(),
//       messageType: z.enum(["text", "image", "document", "link", "system"]),
//       attachments: z.array(z.object({
//         type: z.string(),
//         url: z.string(),
//         filename: z.string().optional(),
//       })).optional(),
//       reactions: z.array(z.object({
//         emoji: z.string(),
//         reactedBy: z.string(),
//       })).optional(),
//     })),
//   })),
//   metadata: z.object({
//     totalConversations: z.number(),
//     totalMessages: z.number(),
//     scrapingTimestamp: z.string(),
//     timeRange: z.string(),
//     accountName: z.string(),
//   }),
// });

// ESSENTIAL: System initialization and health check
export const initializeSystem = createTool({
  name: "initializeSystem",
  description: "Initialize the scraping system and perform health checks",
  parameters: z.object({}),
  handler: async ({}, opts) => {
    const startTime = Date.now();
    try {
      console.log(`🚀 [SYSTEM_INIT] Starting system initialization...`);
      console.log(`🚀 [SYSTEM_INIT] Timestamp: ${new Date().toISOString()}`);
      
      const resultsDir = path.join(__dirname, "../results");
      
      // Perform system health check
      const healthCheck = await performSystemHealthCheck(resultsDir);
      
      if (!healthCheck.healthy) {
        console.error(`❌ [SYSTEM_INIT] System health check failed!`);
        return {
          success: false,
          message: "System health check failed",
          issues: healthCheck.issues,
          duration: Date.now() - startTime,
        };
      }
      
      // Initialize logger
      Logger.init(resultsDir);
      Logger.log('SYSTEM_INIT', 'System initialization completed successfully');
      
      const duration = Date.now() - startTime;
      console.log(`✅ [SYSTEM_INIT] System initialization completed in ${duration}ms`);
      
      return {
        success: true,
        message: "System initialized successfully",
        healthCheck,
        duration,
      };
      
    } catch (error: any) {
      const duration = Date.now() - startTime;
      const errorMsg = error?.message || String(error);
      
      console.error(`❌ [SYSTEM_INIT] Error during system initialization after ${duration}ms:`, errorMsg);
      
      if (error instanceof Error && error.stack) {
        console.error(`❌ [SYSTEM_INIT] Error stack trace:`, error.stack);
      }
      
      return {
        success: false,
        error: errorMsg,
        message: "System initialization failed",
        duration,
      };
    }
  },
});

// ESSENTIAL: Tool for LinkedIn login
export const linkedInLogin = createTool({
  name: "linkedInLogin",
  description: "Log into LinkedIn using manual browser session (no credentials passed)",
  parameters: z.object({
    email: z.string().optional().describe("LinkedIn email address (optional, only for logging)"),
    password: z.string().optional().describe("LinkedIn password (ignored, not stored)"),
  }),
  handler: async ({ email }, opts) => {
    const startTime = Date.now();
    try {
      console.log(`🔐 [LINKEDIN_LOGIN] Starting manual login process${email ? ` for: ${email}` : ""}`);
      console.log(`🔐 [LINKEDIN_LOGIN] Timestamp: ${new Date().toISOString()}`);
      
      const sessionId = opts.network?.state.kv.get("browserbaseSessionID");
      console.log(`🔐 [LINKEDIN_LOGIN] Using browser session ID: ${sessionId}`);
      
      const stagehand = await getStagehand(sessionId!);
      
      // Navigate to LinkedIn login page
      console.log(`🚀 [LINKEDIN_LOGIN] Navigating to LinkedIn login page...`);
      await stagehand.page.goto("https://www.linkedin.com/login");
      
      console.log(`\n📝 [LINKEDIN_LOGIN] Please manually log in using your credentials in the browser session.`);
      console.log(`🌐 [LINKEDIN_LOGIN] Browser session URL: https://browserbase.com/sessions/${sessionId}\n`);
      console.log(`⏳ [LINKEDIN_LOGIN] The script will automatically continue once you have successfully logged in...`);

      const loginTimeout = 300000; // 5 minutes
      const pollInterval = 5000; // 5 seconds
      let loginSuccess = false;

      const startTime = Date.now();
      while (Date.now() - startTime < loginTimeout) {
        const currentUrl = stagehand.page.url();
        if (currentUrl.includes("feed")) {
          console.log(`✅ [LINKEDIN_LOGIN] Login successful! Detected feed URL.`);
          loginSuccess = true;
          break;
        }
        await new Promise(resolve => setTimeout(resolve, pollInterval));
      }

      if (!loginSuccess) {
        throw new Error("Login timeout: The user did not log in within 5 minutes.");
      }
      
      const currentUrl = stagehand.page.url();
      const totalTime = Date.now() - startTime;
      
      console.log(`🔗 [LINKEDIN_LOGIN] Current URL: ${currentUrl}`);
      console.log(`⏱️ [LINKEDIN_LOGIN] Login process completed in ${totalTime}ms`);
      
      return {
        success: true,
        message: "Manual login completed",
        currentUrl,
        duration: totalTime,
      };
      
    } catch (error: any) {
      const totalTime = Date.now() - startTime;
      const errorMsg = error?.message || String(error);
      
      console.error(`❌ [LINKEDIN_LOGIN] Error during login after ${totalTime}ms:`, errorMsg);
      
      if (error instanceof Error && error.stack) {
        console.error(`❌ [LINKEDIN_LOGIN] Error stack trace:`, error.stack);
      }
      
      console.error(`❌ [LINKEDIN_LOGIN] Error type: ${error?.constructor?.name || 'Unknown'}`);
      
      return {
        success: false,
        error: errorMsg,
        message: "An error occurred during the login process",
        duration: totalTime,
      };
    }
  },
});

// ESSENTIAL: Tool for navigating to LinkedIn messages
export const navigateToMessages = createTool({
  name: "navigateToMessages",
  description: "Navigate to LinkedIn messages/DMs section",
  parameters: z.object({}),
  handler: async ({}, opts) => {
    try {
      console.log(`💬 [NAVIGATE_MESSAGES] Navigating to LinkedIn messages...`);
      
      const sessionId = opts.network?.state.kv.get("browserbaseSessionID");
      const stagehand = await getStagehand(sessionId!);
      
      // Navigate to messages page
      await stagehand.page.goto("https://www.linkedin.com/messaging/");
      
      // Wait for messages to load
      await new Promise(resolve => setTimeout(resolve, 5000));
      
      // Take screenshot
      const screenshot = await takeScreenshot(stagehand);
      console.log(`📸 [NAVIGATE_MESSAGES] Messages page screenshot captured`);
      
      const currentUrl = stagehand.page.url();
      console.log(`🔗 [NAVIGATE_MESSAGES] Current URL: ${currentUrl}`);
      
      return {
        success: true,
        message: "Successfully navigated to LinkedIn messages",
        currentUrl,
        screenshot,
      };
      
    } catch (error: any) {
      console.error(`❌ [NAVIGATE_MESSAGES] Error navigating to messages:`, error);
      return {
        success: false,
        error: error?.message || String(error),
        message: "Failed to navigate to LinkedIn messages",
      };
    }
  },
});

// ESSENTIAL: Tool for scrolling conversation list to load more conversations
export const scrollConversationList = createTool({
  name: "scrollConversationList",
  description: "Scroll through the conversation list sidebar to load more conversations that aren't initially visible",
  parameters: z.object({
    scrollAttempts: z.number().default(1).describe("Number of scroll attempts to load more conversations"),
    waitTime: z.number().default(2000).describe("Wait time in milliseconds between scroll attempts"),
  }),
  handler: async ({ scrollAttempts, waitTime }, opts) => {
    const startTime = Date.now();
    try {
      console.log(`🔄 [SCROLL_CONVERSATIONS] Starting conversation list scrolling...`);
      console.log(`🔄 [SCROLL_CONVERSATIONS] Configuration:`);
      console.log(`   - Max scroll attempts: ${scrollAttempts}`);
      console.log(`   - Wait time between scrolls: ${waitTime}ms`);
      console.log(`   - Timestamp: ${new Date().toISOString()}`);
      
      const sessionId = opts.network?.state.kv.get("browserbaseSessionID");
      console.log(`🔄 [SCROLL_CONVERSATIONS] Using browser session: ${sessionId}`);
      
      const stagehand = await getStagehand(sessionId!);
      
      let totalScrolled = 0;
      let lastConversationCount = 0;
      let stableCount = 0;
      const maxStableAttempts = 1; // Stop if count doesn't change for 3 attempts
      
      console.log(`📜 [SCROLL_CONVERSATIONS] Starting ${scrollAttempts} scroll attempts with ${maxStableAttempts} max stable attempts...`);
      
      for (let i = 0; i < scrollAttempts; i++) {
        console.log(`🔄 [SCROLL_CONVERSATIONS] Scroll attempt ${i + 1}/${scrollAttempts}`);
        
        try {
          // Scroll down in the conversation list sidebar
          await stagehand.page.act({
            action: "Scroll down in the conversation list sidebar to load more conversations",
          });
          
          // Wait for new conversations to load
          await new Promise(resolve => setTimeout(resolve, waitTime));
          
          // Check how many conversations are visible now
          const currentConversations = await stagehand.page.extract({
            instruction: "Count the total number of visible conversations in the LinkedIn messages sidebar",
            schema: z.object({
              visibleConversationCount: z.number(),
              hasMoreToLoad: z.boolean().describe("Whether there appear to be more conversations to load below"),
            }) as any,
          });
          
          const currentCount = (currentConversations as any).visibleConversationCount || 0;
          const hasMore = (currentConversations as any).hasMoreToLoad || false;
          
          console.log(`📊 [SCROLL_CONVERSATIONS] Visible conversations: ${currentCount} (was: ${lastConversationCount})`);
          
          // Check if we're making progress
          if (currentCount === lastConversationCount) {
            stableCount++;
            console.log(`⏸️ [SCROLL_CONVERSATIONS] No new conversations loaded (${stableCount}/${maxStableAttempts})`);
            
            if (stableCount >= maxStableAttempts) {
              console.log(`🛑 [SCROLL_CONVERSATIONS] Stopping - no new conversations for ${maxStableAttempts} attempts`);
              break;
            }
          } else {
            stableCount = 0; // Reset stable count if we found new conversations
            totalScrolled += (currentCount - lastConversationCount);
          }
          
          lastConversationCount = currentCount;
          
          // If LinkedIn indicates no more conversations to load, stop
          if (!hasMore) {
            console.log(`🏁 [SCROLL_CONVERSATIONS] LinkedIn indicates no more conversations to load`);
            break;
          }
          
        } catch (scrollError) {
          console.warn(`⚠️ [SCROLL_CONVERSATIONS] Error in scroll attempt ${i + 1}:`, scrollError);
          // Continue with next attempt
        }
      }
      
      console.log(`✅ [SCROLL_CONVERSATIONS] Scrolling completed`);
      console.log(`📈 [SCROLL_CONVERSATIONS] Total conversations loaded: ${lastConversationCount}`);
      console.log(`🆕 [SCROLL_CONVERSATIONS] New conversations found: ${totalScrolled}`);
      
      return {
        success: true,
        message: `Scrolled through conversation list and loaded ${lastConversationCount} total conversations`,
        totalConversations: lastConversationCount,
        newConversationsLoaded: totalScrolled,
        scrollAttempts: scrollAttempts,
      };
      
    } catch (error: any) {
      console.error(`❌ [SCROLL_CONVERSATIONS] Error during conversation list scrolling:`, error);
      return {
        success: false,
        error: error?.message || String(error),
        message: "Failed to scroll conversation list",
      };
    }
  },
});

// ESSENTIAL: Tool for extracting conversation list (after scrolling)
export const extractConversationList = createTool({
  name: "extractConversationList",
  description: "Extract the list of conversations from LinkedIn messages after scrolling to load all conversations",
  parameters: z.object({
    maxConversations: z.number().default(500).describe("Maximum number of conversations to extract"),
  }),
  handler: async ({ maxConversations }, opts) => {
    try {
      console.log(`📝 [EXTRACT_CONVERSATIONS] Extracting conversation list...`);
      
      const sessionId = opts.network?.state.kv.get("browserbaseSessionID");
      const stagehand = await getStagehand(sessionId!);
      
      // Extract conversation list from the sidebar
      const conversationsResult = await stagehand.page.extract({
        instruction: `Extract information about ALL visible conversations in the LinkedIn messages sidebar. For each conversation, get the participant names, whether it's a group chat, the last message preview, and the timestamp. Extract up to ${maxConversations} conversations. Be thorough and get all conversations that are visible after scrolling.`,
        schema: z.object({
          conversations: z.array(z.object({
            participantNames: z.array(z.string()),
            isGroupChat: z.boolean(),
            lastMessagePreview: z.string().optional(),
            timestamp: z.string().optional(),
            unreadCount: z.number().optional(),
            conversationElement: z.string().describe("Unique identifier or text to help locate this conversation"),
          })),
          totalVisible: z.number(),
        }) as any,
      });
      
      let conversations = conversationsResult as any;

      // Apply maxConversations limit from scrapingOptions if provided
      const optsStr = opts.network?.state.kv.get("scrapingOptions") as string | undefined;
      if (optsStr) {
        try {
          const parsed = JSON.parse(optsStr);
          const maxConv = parsed.maxConversations as number | undefined;
          if (maxConv && Array.isArray(conversations.conversations)) {
            conversations.conversations = conversations.conversations.slice(0, maxConv);
          }
        } catch {}
      }
      
      if (!conversations.conversations || conversations.conversations.length === 0) {
        console.log("⚠️ [EXTRACT_CONVERSATIONS] No conversations found.");
        return {
            success: true,
            message: "No conversations found.",
            conversations: [],
            totalVisible: 0,
        };
      }

      console.log(`✅ [EXTRACT_CONVERSATIONS] Found ${conversations.conversations.length} conversations`);
      
      // --- NEW: Process lastMessagePreview immediately and create CSV ---
      try {
        const resultsDir = path.join(__dirname, "../results");
        if (!fs.existsSync(resultsDir)) {
          fs.mkdirSync(resultsDir, { recursive: true });
        }

        // Initialize or get existing CSV path
        let csvPath = await opts.network?.state.kv.get("csvPath") as string | undefined;
        if (!csvPath) {
          const timestamp = new Date().toISOString().replace(/[:.]/g, '-').substring(0, 16);
          csvPath = path.join(resultsDir, `linkedin_contacts_${timestamp}.csv`);
          opts.network?.state.kv.set("csvPath", csvPath);
          
          // Create CSV file with headers immediately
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
          await csvWriter.writeRecords([]); // Write headers
          console.log(`📊 [CSV_INIT] Created CSV file with headers: ${path.basename(csvPath)}`);
        }

        // Process conversation previews for emails immediately
        const openai = getOpenAIClient();
        const contactsFromPreviews: ContactInfo[] = [];
        const conversationsNeedingExtraction: any[] = [];

        console.log(`📧 [PREVIEW_EXTRACT] Processing ${conversations.conversations.length} conversation previews for emails...`);

        for (let i = 0; i < conversations.conversations.length; i++) {
          const conv = conversations.conversations[i];
          const conversationId = `conv_${i + 1}`;
          
          if (!conv.lastMessagePreview || conv.lastMessagePreview.length < 10) {
            conversationsNeedingExtraction.push({...conv, conversationId});
            continue;
          }

          try {
            // Use AI to extract email from preview
            const emailPrompt = `
Analyze this LinkedIn message preview and extract any email addresses that were shared:

Message Preview: "${conv.lastMessagePreview}"
Participant: ${conv.participantNames?.[0] || 'Unknown'}
Timestamp: ${conv.timestamp || 'Unknown'}

If an email address is found, return JSON with:
{
  "firstName": "extracted first name",
  "lastName": "extracted last name", 
  "email": "extracted@email.com",
  "found": true
}

If no email is found, return: {"found": false}

Only extract actual email addresses that were explicitly shared in the message.
`;

            const response = await openai.chat.completions.create({
              model: "gpt-4o-mini",
              messages: [{ role: "user", content: emailPrompt }],
              temperature: 0.1,
            });

            const result = response.choices[0]?.message?.content;
            if (result) {
              // Clean the result to handle markdown code blocks
              let cleanResult = result.trim();
              if (cleanResult.startsWith('```json')) {
                cleanResult = cleanResult.replace(/```json\s*/, '').replace(/\s*```$/, '');
              } else if (cleanResult.startsWith('```')) {
                cleanResult = cleanResult.replace(/```\s*/, '').replace(/\s*```$/, '');
              }
              
              const parsed = JSON.parse(cleanResult);
              if (parsed.found && parsed.email) {
                const contact: ContactInfo = {
                  firstName: parsed.firstName || 'Unknown',
                  lastName: parsed.lastName || 'Unknown',
                  email: parsed.email,
                  participantName: conv.participantNames?.[0] || 'Unknown',
                  timestamp: conv.timestamp || new Date().toISOString(),
                  conversationId: conversationId
                };
                contactsFromPreviews.push(contact);
                console.log(`✅ [PREVIEW_EXTRACT] Found email in preview: ${contact.email} from ${contact.participantName}`);
              } else {
                conversationsNeedingExtraction.push({...conv, conversationId});
              }
            }
          } catch (error) {
            console.warn(`⚠️ [PREVIEW_EXTRACT] Error processing preview for ${conv.participantNames?.[0]}: ${error}`);
            conversationsNeedingExtraction.push({...conv, conversationId});
          }
        }

        // Save contacts found in previews to CSV immediately
        if (contactsFromPreviews.length > 0) {
          await appendContactsToCSV(contactsFromPreviews, csvPath);
          console.log(`🎉 [PREVIEW_EXTRACT] Added ${contactsFromPreviews.length} contacts to CSV from previews!`);
          
          // Update total contacts count
          let totalContacts = await opts.network?.state.kv.get("totalContacts") as number || 0;
          totalContacts += contactsFromPreviews.length;
          opts.network?.state.kv.set("totalContacts", totalContacts);
          console.log(`📊 [PROGRESS] Total contacts found so far: ${totalContacts}`);
        } else {
          console.log(`📭 [PREVIEW_EXTRACT] No emails found in message previews`);
        }

        // Store conversations that need deeper extraction
        opts.network?.state.kv.set("conversationsNeedingExtraction", JSON.stringify(conversationsNeedingExtraction));
        console.log(`📋 [PREVIEW_EXTRACT] ${conversationsNeedingExtraction.length} conversations need deeper message extraction`);

      } catch (previewError) {
        console.error(`❌ [PREVIEW_EXTRACT] Error processing previews:`, previewError);
      }
      // --- END NEW ---
      
 
      // Initialize the master list of scraped conversations in the state
      opts.network?.state.kv.set("scrapedConversations", JSON.stringify([]));

      return {
        success: true,
        message: `Successfully extracted ${conversations.conversations.length} conversations and processed previews for emails`,
        conversations: conversations.conversations,
        totalVisible: conversations.totalVisible,
      };
      
    } catch (error: any) {
      console.error(`❌ [EXTRACT_CONVERSATIONS] Error extracting conversations:`, error);
      return {
        success: false,
        error: error?.message || String(error),
        message: "Failed to extract conversation list",
      };
    }
  },
});

// ESSENTIAL: Tool for extracting messages from a specific conversation
export const extractConversationMessages = createTool({
  name: "extractConversationMessages",
  description: "Extract all messages from a specific conversation",
  parameters: z.object({
    conversationIdentifier: z.string().describe("Identifier to locate the conversation"),
    maxMessages: z.number().default(5).describe("Maximum number of messages to extract"),
  }),
  handler: async ({ conversationIdentifier, maxMessages }, opts) => {
    try {
      console.log(`💬 [EXTRACT_MESSAGES] Extracting messages from conversation: ${conversationIdentifier}`);
      
      const sessionId = opts.network?.state.kv.get("browserbaseSessionID");
      const stagehand = await getStagehand(sessionId!);
      
      // Click on the conversation to open it
      console.log(`🔘 [EXTRACT_MESSAGES] Opening conversation...`);
      await stagehand.page.act({
        action: `Click on the conversation containing "${conversationIdentifier}" to open it`,
      });
      
      // Wait for conversation to load
      await new Promise(resolve => setTimeout(resolve, 3000));
      
      // Scroll to load more messages if needed
      console.log(`📜 [EXTRACT_MESSAGES] Scrolling to load more messages...`);
      for (let i = 0; i < 5; i++) {
        await stagehand.page.act({
          action: "Scroll up in the message area to load older messages",
        });
        await new Promise(resolve => setTimeout(resolve, 2000));
      }
      
      // Extract all messages from the conversation
      const messagesResult = await stagehand.page.extract({
        instruction: `Extract lastest 5 messages from this LinkedIn conversation. For each message, get the sender name, timestamp, message content, and any attachments or reactions. Extract up to ${maxMessages} messages.`,
        schema: z.object({
          conversationInfo: z.object({
            participants: z.array(z.string()),
            isGroupChat: z.boolean(),
            conversationTitle: z.string().optional(),
          }),
          messages: z.array(z.object({
            sender: z.string(),
            timestamp: z.string(),
            content: z.string(),
            messageType: z.enum(["text", "image", "document", "link", "system"]).default("text"),
            attachments: z.array(z.object({
              type: z.string(),
              description: z.string(),
            })).optional(),
            reactions: z.array(z.object({
              emoji: z.string(),
              count: z.number(),
            })).optional(),
          })),
          totalMessages: z.number(),
        }) as any,
      });
      
      const extractedData = messagesResult as any;
      
      console.log(`✅ [EXTRACT_MESSAGES] Extracted ${extractedData.messages.length} messages`);

      // --- ENHANCED: Process emails immediately and update CSV for every message batch ---
      try {
        const resultsDir = path.join(__dirname, "../results");
        if (!fs.existsSync(resultsDir)) {
          fs.mkdirSync(resultsDir, { recursive: true });
        }

        // Initialize or get existing CSV path
        let csvPath = await opts.network?.state.kv.get("csvPath") as string | undefined;
        if (!csvPath) {
          const timestamp = new Date().toISOString().replace(/[:.]/g, '-').substring(0, 16);
          csvPath = path.join(resultsDir, `linkedin_contacts_${timestamp}.csv`);
          opts.network?.state.kv.set("csvPath", csvPath);
          
          // Create CSV file with headers immediately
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
          await csvWriter.writeRecords([]); // Write headers
          console.log(`📊 [CSV_INIT] Created CSV file with headers: ${path.basename(csvPath)}`);
        }

        // Always log message processing attempt
        console.log(`📧 [EMAIL_EXTRACT] Processing ${extractedData.messages.length} messages from conversation: ${conversationIdentifier}`);
        
        // Process this conversation for emails
        const openai = getOpenAIClient();
        const conversationData = [{
          ...extractedData.conversationInfo,
          messages: extractedData.messages,
          totalMessages: extractedData.totalMessages,
          conversationId: conversationIdentifier
        }];
        
        const newContacts = await processConversationsForEmails(conversationData, openai);
        
        // Always update CSV - even if no emails found (for tracking processed conversations)
        if (newContacts.length > 0) {
          // Append new contacts to CSV immediately
          await appendContactsToCSV(newContacts, csvPath);
          console.log(`✅ [CSV_UPDATE] Added ${newContacts.length} contacts to CSV: ${path.basename(csvPath)}`);
          
          // Log each contact found with details
          newContacts.forEach((contact, index) => {
            console.log(`   ${index + 1}. ${contact.firstName} ${contact.lastName} - ${contact.email} (from: ${contact.participantName})`);
          });
          
          // Update total contacts count
          let totalContacts = await opts.network?.state.kv.get("totalContacts") as number || 0;
          totalContacts += newContacts.length;
          opts.network?.state.kv.set("totalContacts", totalContacts);
          console.log(`📊 [PROGRESS] Total contacts found so far: ${totalContacts}`);
          
          // Save a checkpoint after each successful contact extraction
          const processedCount = await opts.network?.state.kv.get("processedConversations") as number || 0;
          await saveCheckpoint(newContacts, processedCount + 1, 0, resultsDir);
          
        } else {
          console.log(`📭 [EMAIL_EXTRACT] No emails found in this conversation (${extractedData.messages.length} messages processed)`);
          
          // Still log progress even when no emails found
          const processedCount = await opts.network?.state.kv.get("processedConversations") as number || 0;
          const newProcessedCount = processedCount + 1;
          opts.network?.state.kv.set("processedConversations", newProcessedCount);
          console.log(`📈 [PROGRESS] Processed ${newProcessedCount} conversations total`);
        }

        // Always ensure CSV file exists and is accessible
        if (fs.existsSync(csvPath)) {
          const stats = fs.statSync(csvPath);
          console.log(`📄 [CSV_STATUS] CSV file size: ${stats.size} bytes, last modified: ${stats.mtime.toISOString()}`);
        } else {
          console.warn(`⚠️ [CSV_STATUS] CSV file not found at: ${csvPath}`);
        }

      } catch (emailError) {
        console.error(`❌ [EMAIL_EXTRACT] Error processing emails for conversation ${conversationIdentifier}:`, emailError);
        
        // Still track the conversation as processed even if email extraction failed
        const processedCount = await opts.network?.state.kv.get("processedConversations") as number || 0;
        opts.network?.state.kv.set("processedConversations", processedCount + 1);
      }

      // Save the conversation data to state for backup
      const existingConversationsStr = await opts.network?.state.kv.get("scrapedConversations");
      const existingConversations = existingConversationsStr ? JSON.parse(existingConversationsStr as string) : [];
      
      existingConversations.push({
          ...extractedData.conversationInfo,
          messages: extractedData.messages,
          totalMessages: extractedData.totalMessages
      });

      opts.network?.state.kv.set("scrapedConversations", JSON.stringify(existingConversations));
      console.log(`💾 [STATE_UPDATE] Processed conversation ${existingConversations.length}`);
      // --- END NEW ---
      
      return {
        success: true,
        message: `Successfully extracted ${extractedData.messages.length} messages and saved to state`,
        conversationInfo: extractedData.conversationInfo,
        messages: extractedData.messages,
        totalMessages: extractedData.totalMessages,
      };
      
    } catch (error: any) {
      console.error(`❌ [EXTRACT_MESSAGES] Error extracting messages:`, error);
      return {
        success: false,
        error: error?.message || String(error),
        message: "Failed to extract messages from conversation",
      };
    }
  },
});

// NEW: Tool for providing final summary and saving backup JSON
export const finalizeScraping = createTool({
    name: "finalizeScraping",
    description: "Provides final summary of the scraping process and saves a backup JSON file with all conversation data.",
    parameters: z.object({}),
    handler: async ({}, opts) => {
        try {
            console.log(`🏁 [FINALIZE] Finalizing scraping process...`);

            const conversationsStr = await opts.network?.state.kv.get("scrapedConversations");
            const conversations = conversationsStr ? JSON.parse(conversationsStr as string) : [];
            const totalContacts = await opts.network?.state.kv.get("totalContacts") as number || 0;
            const csvPath = await opts.network?.state.kv.get("csvPath") as string || "No CSV created";

            const resultsDir = path.join(__dirname, "../results");
            if (!fs.existsSync(resultsDir)) {
                fs.mkdirSync(resultsDir, { recursive: true });
            }

            // Save backup JSON with all conversation data
            const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
            const jsonFilename = `linkedin_dm_backup_${timestamp}.json`;
            const jsonFilepath = path.join(resultsDir, jsonFilename);
            
            const backupData = {
                conversations,
                totalConversations: conversations.length,
                totalMessages: conversations.reduce((sum: number, conv: any) => sum + (conv.messages?.length || 0), 0),
                totalContactsFound: totalContacts,
                scrapingTimestamp: new Date().toISOString(),
                csvPath: csvPath
            };
            
            fs.writeFileSync(jsonFilepath, JSON.stringify(backupData, null, 2));
            console.log(`✅ [FINALIZE] Backup JSON saved to: ${jsonFilepath}`);

            // Generate final summary
            const summary = {
                totalConversations: conversations.length,
                totalMessages: backupData.totalMessages,
                totalContactsFound: totalContacts,
                csvFile: csvPath ? path.basename(csvPath) : "No CSV created",
                jsonBackup: jsonFilename,
                timestamp: new Date().toISOString()
            };

            console.log(`\n🎉 [FINALIZE] LinkedIn DM scraping completed successfully!`);
            console.log(`📊 Final Summary:`);
            console.log(`   - Conversations processed: ${summary.totalConversations}`);
            console.log(`   - Messages analyzed: ${summary.totalMessages}`);
            console.log(`   - Contacts with emails found: ${summary.totalContactsFound}`);
            console.log(`📁 Files created:`);
            console.log(`   - Real-time CSV: ${summary.csvFile}`);
            console.log(`   - Backup JSON: ${summary.jsonBackup}`);
            console.log(`\n✨ The CSV file has been updated in real-time throughout the scraping process!`);

            return {
                success: true,
                message: `Scraping completed! Found ${totalContacts} contacts across ${conversations.length} conversations.`,
                summary,
                csvPath,
                jsonPath: jsonFilepath
            };

        } catch (error: any) {
            console.error(`❌ [FINALIZE] Error during finalization:`, error);
            return {
                success: false,
                error: error?.message || String(error),
                message: "An error occurred during finalization.",
            };
        }
    },
});

// ESSENTIAL: Main LinkedIn DM scraping agent
export const linkedInDMScrapingAgent = createAgent({
  name: "linkedin_dm_scraping_agent",
  description: "I am a specialized agent for scraping LinkedIn direct messages and extracting contact emails",
  system: `You are a specialized agent for scraping LinkedIn direct messages and extracting email addresses from conversations. You operate alone.
You have been provided with a set of tools to accomplish your task. You must use these tools to perform actions. Do not attempt to delegate tasks to other agents.

Your tools are:
- \`initializeSystem\`: To perform system health checks and initialize logging.
- \`linkedInLogin\`: To log into LinkedIn.
- \`navigateToMessages\`: To navigate to the messages page.
- \`scrollConversationList\`: To scroll through the conversation list sidebar and load ALL conversations (not just the initially visible ones).
- \`extractConversationList\`: To get a list of all conversations after scrolling.
- \`extractConversationMessages\`: To get all messages from a single conversation. This tool IMMEDIATELY processes emails from the conversation and updates the CSV file in real-time.
- \`finalizeScraping\`: To provide final summary and save backup JSON file.

Your workflow is as follows:
1. Use the \`initializeSystem\` tool to perform health checks and initialize the system.
2. Use the \`linkedInLogin\` tool to log into LinkedIn.
3. Use the \`navigateToMessages\` tool to navigate to the messages page.
4. Use the \`scrollConversationList\` tool to scroll through the conversation list sidebar and load ALL conversations. This is CRITICAL - LinkedIn only shows a few conversations initially, but scrolling will load hundreds more.
5. Use the \`extractConversationList\` tool to get a list of all conversations after scrolling. This tool will:
   - Extract conversation metadata including lastMessagePreview
   - IMMEDIATELY process message previews for email addresses using AI (GPT-4o-mini)
   - CREATE the CSV file and add any contacts found in previews
   - Identify conversations that need deeper message extraction (no emails in preview)
6. For conversations that need deeper extraction, use the \`extractConversationMessages\` tool to get full message history. This tool will:
   - Extract all messages from the conversation
   - Process the full messages for email addresses using AI
   - UPDATE the CSV file with any additional contacts found
   - Log each found contact and running total
7. After you have iterated through ALL conversations, use the \`finalizeScraping\` tool as your final step to:
   - Provide a summary of all processed conversations and contacts
   - Save a backup JSON file with all conversation data
   - Confirm the location of the real-time updated CSV file
8. Once finalization is complete, your task is finished.

IMPORTANT: The CSV file is built incrementally as each conversation is processed, so you can monitor progress in real-time!

IMPORTANT: 
- The main goal is to find email addresses sent by other people in the conversations and create a CSV file with their contact information.
- You MUST use the scrollConversationList tool before extracting conversations to ensure you get ALL conversations, not just the first few visible ones.
- Be thorough in processing all conversations to maximize email discovery.

Think step-by-step and call one tool at a time.`,
  tools: [initializeSystem, linkedInLogin, navigateToMessages, scrollConversationList, extractConversationList, extractConversationMessages, finalizeScraping],
});

// ESSENTIAL: Create a simple network for the LinkedIn DM scraping
export const linkedInDMScrapingNetwork = createNetwork({
  name: "LinkedIn DM Scraping Network",
  agents: [linkedInDMScrapingAgent],
  maxIter: 20,
  defaultModel: openai({
    model: "gpt-4.1",
  }),
});
