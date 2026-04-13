# Redact - AI-Powered PII Sanitization

A production-ready PII (Personally Identifiable Information) detection and redaction service powered by Anthropic's Claude. Upload transcripts or text files and automatically sanitize sensitive data.

## ✨ Features

- **AI-Powered Detection** - Uses Claude to intelligently identify PII in context
- **13+ PII Categories** - Credit cards, SSNs, emails, phones, addresses, names, and more
- **Side-by-Side View** - Compare original vs redacted text
- **Highlighted Redactions** - Visual indicators for each redaction
- **Multiple Input Methods** - Upload files or paste text directly
- **Export Options** - Download redacted files or copy to clipboard
- **Detailed Reports** - See exactly what was redacted and why

## 🛡️ PII Categories Detected

| Category | Examples |
|----------|----------|
| 💳 Credit Cards | 4532-1234-5678-9012 |
| 🔐 SSN | 123-45-6789 |
| 📧 Email | john@example.com |
| 📱 Phone | (555) 123-4567 |
| 📍 Address | 123 Main St, City, ST 12345 |
| 👤 Names | John Smith |
| 🎂 DOB | January 15, 1990 |
| 🏦 Bank Accounts | Account #12345678 |
| 🌐 IP Addresses | 192.168.1.1 |
| 🛂 Passport | AB1234567 |
| 🚗 Driver's License | D1234567 |
| 🏥 Medical IDs | MRN: 12345 |

## 🚀 Quick Start

### Option 1: Docker (Recommended)

```bash
# 1. Clone or extract the project
cd redact

# 2. Create environment file
cp .env.example .env

# 3. Add your Anthropic API key
echo "ANTHROPIC_API_KEY=sk-ant-your-key-here" >> .env

# 4. Start the services
docker-compose up -d

# 5. Open http://localhost:3001
```

### Option 2: Manual Setup

#### Backend

```bash
cd backend
python -m venv venv
source venv/bin/activate  # Windows: venv\Scripts\activate
pip install -r requirements.txt

export ANTHROPIC_API_KEY="sk-ant-your-key-here"
uvicorn main:app --host 0.0.0.0 --port 8001 --reload
```

#### Frontend

```bash
cd frontend
npm install
npm run dev
```

## 📁 Project Structure

```
redact/
├── backend/
│   ├── main.py              # FastAPI application
│   ├── requirements.txt     # Python dependencies
│   └── Dockerfile
├── frontend/
│   ├── src/
│   │   ├── App.jsx          # Main React component
│   │   └── main.jsx         # Entry point
│   ├── index.html
│   ├── package.json
│   └── Dockerfile
├── docker-compose.yml
└── README.md
```

## 🔌 API Reference

### Redact Text

```http
POST /api/redact
Content-Type: application/json

{
  "text": "Call John at 555-123-4567",
  "categories": ["phone", "name"],  // Optional: filter categories
  "custom_instructions": ""          // Optional: additional guidance
}
```

### Upload File

```http
POST /api/redact/file
Content-Type: multipart/form-data

file: transcript.txt
categories: phone,email  // Optional
```

### Response

```json
{
  "id": "abc12345",
  "filename": "transcript.txt",
  "original_text": "Call John at 555-123-4567",
  "redacted_text": "Call [NAME_REDACTED] at [PHONE_REDACTED]",
  "pii_found": [
    {
      "category": "name",
      "original": "John",
      "replacement": "[NAME_REDACTED]",
      "context": "Person's first name"
    },
    {
      "category": "phone",
      "original": "555-123-4567",
      "replacement": "[PHONE_REDACTED]",
      "context": "Contact phone number"
    }
  ],
  "summary": {
    "name": { "count": 1, "label": "Personal Names" },
    "phone": { "count": 1, "label": "Phone Numbers" }
  }
}
```

### Download Redacted File

```http
GET /api/results/{result_id}/download
```

### Get Redaction Report

```http
GET /api/results/{result_id}/report
```

## 🔧 Configuration

### Environment Variables

| Variable | Required | Default | Description |
|----------|----------|---------|-------------|
| `ANTHROPIC_API_KEY` | Yes | - | Your Anthropic API key |
| `API_URL` | No | `http://localhost:8001` | Backend URL for frontend |

## 💡 Usage Tips

1. **For transcripts**: Upload the .txt file directly from VoxScribe's output
2. **For bulk processing**: Use the API directly for automation
3. **Custom categories**: Pass specific categories to focus detection
4. **Context matters**: Claude understands context - "Speaker 1" won't be redacted as a name

## 🔒 Security Notes

- Files are stored temporarily and can be deleted via API
- Original text is only stored in memory by default
- API key is never exposed to the frontend
- Consider adding authentication for production use

## 📊 Example Use Case

**Input (transcript from a call):**
```
[0:00] Hi, this is John Smith calling about my account.
[0:05] Sure, can you verify your card number?
[0:10] It's 4532-1234-5678-9012.
[0:15] And your email for confirmation?
[0:20] john.smith@email.com
```

**Output:**
```
[0:00] Hi, this is [NAME_REDACTED] calling about my account.
[0:05] Sure, can you verify your card number?
[0:10] It's [CREDIT_CARD_REDACTED].
[0:15] And your email for confirmation?
[0:20] [EMAIL_REDACTED]
```

## 🤝 Integration with VoxScribe

Redact pairs perfectly with VoxScribe:

1. Transcribe your video with VoxScribe
2. Download the transcript (.txt)
3. Upload to Redact
4. Download the sanitized version

---

Built with the same design principles as VoxScribe 🎨
