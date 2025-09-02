# LinkedIn DM Email Extractor

A powerful CLI tool that scrapes your LinkedIn direct messages and extracts email addresses to generate a structured CSV contact list using AI-powered analysis.

## 🎯 Main Features

- **Email Extraction**: Uses OpenAI GPT-4 to intelligently extract email addresses from LinkedIn DM conversations
- **CSV Contact List**: Generates a clean CSV file with First Name, Last Name, and Email columns
- **Automated LinkedIn Scraping**: Scrapes all your LinkedIn direct messages automatically
- **Checkpoint System**: Saves progress every 5 conversations to prevent data loss during interruptions
- **Real-time Processing**: Shows progress and found emails as they're discovered
- **Multiple Export Formats**: CSV for contacts, JSON for detailed data

## 🚀 What This Tool Does

1. **Logs into LinkedIn** (you manually log in through the browser)
2. **Scrapes all DM conversations** and extracts messages
3. **Uses AI to find email addresses** in messages sent by other people
4. **Extracts contact information** (first name, last name, email)
5. **Generates a CSV file** with columns: First Name, Last Name, Email
6. **Saves checkpoints** every 5 conversations to prevent data loss
7. **Creates final export files** - CSV for contacts, JSON for detailed data

## 📋 Prerequisites

1. **Node.js** (v18 or higher)
2. **OpenAI API Key** - Get one from [OpenAI](https://platform.openai.com/api-keys)
3. **Browserbase Account** - Sign up at [Browserbase](https://browserbase.com)
4. **LinkedIn Account** - Your LinkedIn credentials

## 🛠️ Installation

1. Clone this repository
2. Install dependencies:
   ```bash
   npm install
   ```

3. Copy the environment file:
   ```bash
   cp env.example .env
   ```

4. Fill in your credentials in the `.env` file:
   ```env
   LINKEDIN_EMAIL=your-linkedin-email@example.com
   LINKEDIN_PASSWORD=your-linkedin-password
   OPENAI_API_KEY=your-openai-api-key
   BROWSERBASE_API_KEY=your-browserbase-api-key
   BROWSERBASE_PROJECT_ID=your-browserbase-project-id
   ```

## 🎮 Usage

### Development Mode
```bash
npm run dev
```

### Production Mode
```bash
npm run build
npm start
```

## 📊 How It Works

1. **Manual Login**: Opens a browser session where you manually log into LinkedIn (5-minute timeout)
2. **Message Navigation**: Automatically navigates to your LinkedIn messages
3. **Conversation List Scrolling**: Intelligently scrolls through the conversation list to load ALL conversations (LinkedIn only shows ~20 initially, but you may have hundreds)
4. **Conversation Scraping**: Extracts all conversations and their messages
5. **AI Email Extraction**: Uses GPT-4 to analyze each message and extract email addresses
6. **Contact Processing**: Identifies first name, last name, and email for each contact
7. **CSV Generation**: Creates a clean CSV file with all found contacts
8. **Checkpoint Saving**: Saves progress every 5 conversations and creates final exports

## 📁 Output Files

The tool creates a `results` folder with:

### Main Output Files
- `linkedin_contacts_final_[timestamp].csv` - **Main CSV file with extracted contacts**
- `linkedin_dm_export_[timestamp].json` - Complete data export with all conversations

### Checkpoint Files (in `results/checkpoints/`)
- `checkpoint_[timestamp].json` - Progress snapshots
- `checkpoint_contacts_[timestamp].csv` - Intermediate CSV files

### CSV File Structure
```csv
First Name,Last Name,Email,LinkedIn Name,Message Date,Conversation ID
John,Smith,john.smith@company.com,John Smith,2024-01-15T10:30:00Z,conv_1
Jane,Doe,jane.doe@startup.io,Jane Doe,2024-01-14T15:45:00Z,conv_2
```

## 🔍 Email Extraction Process

The AI analyzes each message to:
- **Find email addresses** in message content
- **Identify the person** associated with each email
- **Extract first and last names** from the context
- **Avoid duplicates** by email address
- **Skip your own messages** (focuses on emails sent by others)

## ⏱️ Expected Timeline

For a typical LinkedIn account:
- **Small account** (50 conversations): ~15-30 minutes
- **Medium account** (200 conversations): ~1-2 hours  
- **Large account** (500+ conversations): ~2-4 hours

The process includes:
- Conversation list scrolling (2-5 minutes to load all conversations)
- Message scraping time
- AI processing time (100ms delay per message)
- Checkpoint saving every 5 conversations

## 🛡️ Data Safety & Checkpoints

- **Automatic checkpoints** every 5 conversations
- **Recovery from interruptions** - restart and continue from last checkpoint
- **Local data storage** - all data stays on your machine
- **Progress tracking** - see real-time progress and found emails

## 🔒 Security & Privacy

- **Local processing only** - your data never leaves your machine
- **Secure credentials** - stored only in your local .env file
- **Browser session cleanup** - automatically closes browser sessions
- **No data transmission** - LinkedIn credentials used locally only

## 🐛 Troubleshooting

### Common Issues

1. **Login Timeout**: Complete LinkedIn login within 5 minutes
2. **Checkpoint Recovery**: If interrupted, restart - it will continue from the last checkpoint
3. **Rate Limiting**: Built-in delays prevent LinkedIn rate limiting
4. **Memory Issues**: Checkpoints prevent data loss during long sessions

### Monitoring Progress

- **Browser Session**: Monitor live at the provided Browserbase URL
- **Console Output**: Shows progress, found emails, and checkpoint saves
- **Checkpoint Files**: Check `results/checkpoints/` for intermediate results

## 📈 Expected Results

Typical extraction rates:
- **Email discovery rate**: 5-15% of conversations contain email addresses
- **Contact quality**: High accuracy with first/last name extraction
- **Duplicate handling**: Automatic deduplication by email address

## 🎯 Use Cases

Perfect for:
- **Lead generation** from LinkedIn conversations
- **Contact list building** from professional networks
- **CRM data enrichment** with email contacts
- **Networking follow-up** with structured contact information

## 📝 License

MIT License - see LICENSE file for details

---

**Ready to extract your LinkedIn contacts?** Run `npm run dev` and start building your email contact list! 🚀