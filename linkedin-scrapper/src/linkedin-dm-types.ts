import { z } from "zod";

// Core LinkedIn DM data structures
export type LinkedInMessage = {
  messageId: string;
  sender: string;
  timestamp: string;
  content: string;
  messageType: "text" | "image" | "document" | "link" | "system";
  attachments?: Array<{
    type: string;
    url: string;
    filename?: string;
    size?: number;
  }>;
  reactions?: Array<{
    emoji: string;
    reactedBy: string;
    timestamp: string;
  }>;
  isEdited?: boolean;
  editTimestamp?: string;
  replyTo?: string; // Reference to another message ID
};

export type LinkedInConversation = {
  conversationId: string;
  participants: Array<{
    name: string;
    profileUrl?: string;
    profilePicture?: string;
    title?: string;
    company?: string;
  }>;
  isGroupChat: boolean;
  conversationTitle?: string;
  createdDate: string;
  lastMessageTime: string;
  messageCount: number;
  unreadCount: number;
  isArchived: boolean;
  messages: LinkedInMessage[];
  tags?: string[];
};

export type LinkedInDMExportData = {
  conversations: LinkedInConversation[];
  metadata: {
    totalConversations: number;
    totalMessages: number;
    scrapingTimestamp: string;
    timeRange: string;
    accountInfo: {
      name: string;
      email: string;
      profileUrl?: string;
    };
    exportOptions: {
      includeAttachments: boolean;
      includeGroupMessages: boolean;
      downloadMedia: boolean;
      exportFormat: string;
    };
  };
  statistics: {
    messagesByType: Record<string, number>;
    conversationsByParticipantCount: Record<string, number>;
    activityByMonth: Array<{
      month: string;
      messageCount: number;
      conversationCount: number;
    }>;
    topContacts: Array<{
      name: string;
      messageCount: number;
      lastContact: string;
    }>;
  };
};

// Schemas for validation
export const LinkedInMessageSchema = z.object({
  messageId: z.string(),
  sender: z.string(),
  timestamp: z.string(),
  content: z.string(),
  messageType: z.enum(["text", "image", "document", "link", "system"]),
  attachments: z.array(z.object({
    type: z.string(),
    url: z.string(),
    filename: z.string().optional(),
    size: z.number().optional(),
  })).optional(),
  reactions: z.array(z.object({
    emoji: z.string(),
    reactedBy: z.string(),
    timestamp: z.string(),
  })).optional(),
  isEdited: z.boolean().optional(),
  editTimestamp: z.string().optional(),
  replyTo: z.string().optional(),
});

export const LinkedInConversationSchema = z.object({
  conversationId: z.string(),
  participants: z.array(z.object({
    name: z.string(),
    profileUrl: z.string().optional(),
    profilePicture: z.string().optional(),
    title: z.string().optional(),
    company: z.string().optional(),
  })),
  isGroupChat: z.boolean(),
  conversationTitle: z.string().optional(),
  createdDate: z.string(),
  lastMessageTime: z.string(),
  messageCount: z.number(),
  unreadCount: z.number(),
  isArchived: z.boolean(),
  messages: z.array(LinkedInMessageSchema),
  tags: z.array(z.string()).optional(),
});

export const LinkedInDMExportSchema = z.object({
  conversations: z.array(LinkedInConversationSchema),
  metadata: z.object({
    totalConversations: z.number(),
    totalMessages: z.number(),
    scrapingTimestamp: z.string(),
    timeRange: z.string(),
    accountInfo: z.object({
      name: z.string(),
      email: z.string(),
      profileUrl: z.string().optional(),
    }),
    exportOptions: z.object({
      includeAttachments: z.boolean(),
      includeGroupMessages: z.boolean(),
      downloadMedia: z.boolean(),
      exportFormat: z.string(),
    }),
  }),
  statistics: z.object({
    messagesByType: z.record(z.number()),
    conversationsByParticipantCount: z.record(z.number()),
    activityByMonth: z.array(z.object({
      month: z.string(),
      messageCount: z.number(),
      conversationCount: z.number(),
    })),
    topContacts: z.array(z.object({
      name: z.string(),
      messageCount: z.number(),
      lastContact: z.string(),
    })),
  }),
});

// Utility types for scraping progress
export type ScrapingProgress = {
  stage: "login" | "navigation" | "conversation_list" | "message_extraction" | "data_processing" | "completed" | "error";
  currentConversation?: number;
  totalConversations?: number;
  currentMessages?: number;
  totalMessages?: number;
  message: string;
  timestamp: string;
  error?: string;
};

export type ScrapingSession = {
  sessionId: string;
  startTime: string;
  endTime?: string;
  status: "starting" | "running" | "completed" | "failed";
  progress: ScrapingProgress[];
  credentials: {
    email: string;
    // password should never be stored
  };
  options: {
    exportFormat: string;
    includeAttachments: boolean;
    includeGroupMessages: boolean;
    timeRange: string;
    downloadMedia: boolean;
  };
  results?: LinkedInDMExportData;
  errors?: string[];
};

// New types for email extraction
export type ContactInfo = {
  firstName: string;
  lastName: string;
  email: string;
  conversationId?: string;
  participantName?: string;
  messageContent?: string;
  timestamp?: string;
};

export type EmailExtractionResult = {
  contacts: ContactInfo[];
  totalProcessedConversations: number;
  totalProcessedMessages: number;
  extractionTimestamp: string;
  errors?: string[];
};

export const ContactInfoSchema = z.object({
  firstName: z.string(),
  lastName: z.string(),
  email: z.string().email(),
  conversationId: z.string().optional(),
  participantName: z.string().optional(),
  messageContent: z.string().optional(),
  timestamp: z.string().optional(),
});

export const EmailExtractionResultSchema = z.object({
  contacts: z.array(ContactInfoSchema),
  totalProcessedConversations: z.number(),
  totalProcessedMessages: z.number(),
  extractionTimestamp: z.string(),
  errors: z.array(z.string()).optional(),
});
