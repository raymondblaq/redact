"""
Redact API - PII Sanitization Service
Uses Anthropic Claude to intelligently detect and redact sensitive information
"""

import os
import uuid
import json
import re
from pathlib import Path
from typing import Optional
from datetime import datetime

from fastapi import FastAPI, UploadFile, File, HTTPException, Form
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, PlainTextResponse
from pydantic import BaseModel
import anthropic

# ============================================================
# Configuration
# ============================================================

UPLOAD_DIR = Path("uploads")
OUTPUT_DIR = Path("outputs")
MAX_FILE_SIZE = 10 * 1024 * 1024  # 10MB for text files

# Create directories
for dir_path in [UPLOAD_DIR, OUTPUT_DIR]:
    dir_path.mkdir(exist_ok=True)

# PII Categories
PII_CATEGORIES = {
    "credit_card": {
        "label": "Credit Card Numbers",
        "icon": "💳",
        "color": "#EF4444",
        "placeholder": "[CREDIT_CARD_REDACTED]"
    },
    "ssn": {
        "label": "Social Security Numbers",
        "icon": "🔐",
        "color": "#F59E0B",
        "placeholder": "[SSN_REDACTED]"
    },
    "email": {
        "label": "Email Addresses",
        "icon": "📧",
        "color": "#10B981",
        "placeholder": "[EMAIL_REDACTED]"
    },
    "phone": {
        "label": "Phone Numbers",
        "icon": "📱",
        "color": "#6366F1",
        "placeholder": "[PHONE_REDACTED]"
    },
    "address": {
        "label": "Physical Addresses",
        "icon": "📍",
        "color": "#EC4899",
        "placeholder": "[ADDRESS_REDACTED]"
    },
    "name": {
        "label": "Personal Names",
        "icon": "👤",
        "color": "#8B5CF6",
        "placeholder": "[NAME_REDACTED]"
    },
    "dob": {
        "label": "Dates of Birth",
        "icon": "🎂",
        "color": "#14B8A6",
        "placeholder": "[DOB_REDACTED]"
    },
    "bank_account": {
        "label": "Bank Account Numbers",
        "icon": "🏦",
        "color": "#F97316",
        "placeholder": "[BANK_ACCOUNT_REDACTED]"
    },
    "ip_address": {
        "label": "IP Addresses",
        "icon": "🌐",
        "color": "#06B6D4",
        "placeholder": "[IP_REDACTED]"
    },
    "passport": {
        "label": "Passport Numbers",
        "icon": "🛂",
        "color": "#84CC16",
        "placeholder": "[PASSPORT_REDACTED]"
    },
    "drivers_license": {
        "label": "Driver's License Numbers",
        "icon": "🚗",
        "color": "#A855F7",
        "placeholder": "[LICENSE_REDACTED]"
    },
    "medical": {
        "label": "Medical Record Numbers",
        "icon": "🏥",
        "color": "#EF4444",
        "placeholder": "[MEDICAL_ID_REDACTED]"
    },
    "other": {
        "label": "Other Sensitive Data",
        "icon": "⚠️",
        "color": "#64748B",
        "placeholder": "[SENSITIVE_REDACTED]"
    }
}

# =============================================================
# EXCLUDED CATEGORIES - Add category keys here to skip them
# These will NOT be redacted even if Claude detects them
# =============================================================
EXCLUDED_CATEGORIES = ["name"]

# ============================================================
# App Setup
# ============================================================

app = FastAPI(
    title="Redact API",
    description="PII Sanitization Service powered by Claude",
    version="1.0.0"
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ============================================================
# Models
# ============================================================

class PIIItem(BaseModel):
    category: str
    original: str
    replacement: str
    start: int
    end: int
    context: Optional[str] = None

class RedactionResult(BaseModel):
    id: str
    filename: str
    original_text: str
    redacted_text: str
    pii_found: list[PIIItem]
    summary: dict
    created_at: str

class RedactionRequest(BaseModel):
    text: str
    categories: Optional[list[str]] = None  # If None, detect all
    custom_instructions: Optional[str] = None

# In-memory storage
results: dict[str, RedactionResult] = {}

# ============================================================
# Claude PII Detection
# ============================================================

def detect_and_redact_pii(
    text: str, 
    categories: list[str] = None,
    custom_instructions: str = None
) -> tuple[str, list[PIIItem], dict]:
    """
    Use Claude to detect PII and return redacted text with details.
    """
    client = anthropic.Anthropic(api_key=os.environ.get("ANTHROPIC_API_KEY"))
    
    # Build the exclusion instruction
    if EXCLUDED_CATEGORIES:
        exclusion_note = f"\n\nIMPORTANT: Do NOT redact these categories (they are not sensitive for this use case): {', '.join(EXCLUDED_CATEGORIES)}"
    else:
        exclusion_note = ""
    
    # Build category list for prompt
    if categories:
        category_list = [PII_CATEGORIES[c]["label"] for c in categories if c in PII_CATEGORIES]
    else:
        category_list = [v["label"] for v in PII_CATEGORIES.values()]
    
    categories_str = ", ".join(category_list)
    
    custom_section = ""
    if custom_instructions:
        custom_section = f"\n\nAdditional instructions from user:\n{custom_instructions}"
    
    prompt = f"""Analyze the following text and identify ALL personally identifiable information (PII) and sensitive data.

Categories to detect: {categories_str}
{exclusion_note}

For each piece of PII found, return a JSON object with:
- "category": one of: credit_card, ssn, email, phone, address, dob, bank_account, ip_address, passport, drivers_license, medical, other
- "original": the exact text that should be redacted
- "context": a brief description of what this data represents (e.g., "Customer's email address", "Speaker's credit card number")

Be thorough but precise. Only flag actual PII, not generic references.

Examples of what TO redact:
- "My card number is 4532-1234-5678-9012" → redact the card number
- "Call me at 555-123-4567" → redact the phone number
- "Send it to john.smith@email.com" → redact the email

Examples of what NOT to redact:
- "Please enter your credit card number" → generic instruction, no actual PII
- "The phone number format should be..." → discussing format, not actual number
- "Speaker 1" or "Speaker 2" → not real names
{custom_section}

TEXT TO ANALYZE:
---
{text}
---

Respond with ONLY a valid JSON array of PII items found. If no PII is found, respond with an empty array [].
Example response format:
[
  {{"category": "credit_card", "original": "4532-1234-5678-9012", "context": "Customer payment card"}},
  {{"category": "email", "original": "john@example.com", "context": "Contact email address"}}
]"""

    try:
        response = client.messages.create(
            model="claude-sonnet-4-20250514",
            max_tokens=4096,
            messages=[
                {"role": "user", "content": prompt}
            ]
        )
        
        response_text = response.content[0].text.strip()
        
        # Parse JSON response
        # Handle potential markdown code blocks
        if response_text.startswith("```"):
            response_text = re.sub(r'^```json?\n?', '', response_text)
            response_text = re.sub(r'\n?```$', '', response_text)
        
        pii_items_raw = json.loads(response_text)
        
    except json.JSONDecodeError as e:
        print(f"JSON parse error: {e}")
        print(f"Response was: {response_text}")
        # Fall back to regex-based detection
        pii_items_raw = fallback_regex_detection(text)
    except Exception as e:
        print(f"Claude API error: {e}")
        pii_items_raw = fallback_regex_detection(text)
    
    # Process and create redacted text
    pii_items = []
    redacted_text = text
    summary = {}
    
    # Sort by length (longest first) to avoid partial replacements
    pii_items_raw.sort(key=lambda x: len(x.get("original", "")), reverse=True)
    
    for item in pii_items_raw:
        category = item.get("category", "other")
        original = item.get("original", "")
        context = item.get("context", "")
        
        # Skip excluded categories
        if category in EXCLUDED_CATEGORIES:
            print(f"Skipping excluded category '{category}': {original[:50]}")
            continue
        
        if not original or original not in text:
            continue
        
        # Get replacement placeholder (fall back to "other" for unknown categories)
        placeholder = PII_CATEGORIES.get(category, PII_CATEGORIES["other"])["placeholder"]
        
        # If category not in our list, treat as "other"
        if category not in PII_CATEGORIES:
            category = "other"
        
        # Find position in original text
        start = text.find(original)
        end = start + len(original) if start >= 0 else -1
        
        # Create PII item
        pii_item = PIIItem(
            category=category,
            original=original,
            replacement=placeholder,
            start=start,
            end=end,
            context=context
        )
        pii_items.append(pii_item)
        
        # Replace in redacted text
        redacted_text = redacted_text.replace(original, placeholder)
        
        # Update summary
        if category not in summary:
            summary[category] = {
                "count": 0,
                "label": PII_CATEGORIES.get(category, PII_CATEGORIES["other"])["label"],
                "icon": PII_CATEGORIES.get(category, PII_CATEGORIES["other"])["icon"],
                "color": PII_CATEGORIES.get(category, PII_CATEGORIES["other"])["color"]
            }
        summary[category]["count"] += 1
    
    return redacted_text, pii_items, summary


def fallback_regex_detection(text: str) -> list[dict]:
    """
    Fallback regex-based PII detection if Claude fails.
    """
    pii_items = []
    
    # Credit card patterns
    if "credit_card" not in EXCLUDED_CATEGORIES:
        cc_pattern = r'\b(?:\d{4}[-\s]?){3}\d{4}\b'
        for match in re.finditer(cc_pattern, text):
            pii_items.append({
                "category": "credit_card",
                "original": match.group(),
                "context": "Potential credit card number"
            })
    
    # SSN pattern
    if "ssn" not in EXCLUDED_CATEGORIES:
        ssn_pattern = r'\b\d{3}[-\s]?\d{2}[-\s]?\d{4}\b'
        for match in re.finditer(ssn_pattern, text):
            # Avoid matching phone numbers
            if not re.match(r'^\d{3}[-\s]?\d{3}[-\s]?\d{4}$', match.group()):
                pii_items.append({
                    "category": "ssn",
                    "original": match.group(),
                    "context": "Potential SSN"
                })
    
    # Email pattern
    if "email" not in EXCLUDED_CATEGORIES:
        email_pattern = r'\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Z|a-z]{2,}\b'
        for match in re.finditer(email_pattern, text):
            pii_items.append({
                "category": "email",
                "original": match.group(),
                "context": "Email address"
            })
    
    # Phone pattern (US)
    if "phone" not in EXCLUDED_CATEGORIES:
        phone_pattern = r'\b(?:\+?1[-.\s]?)?\(?\d{3}\)?[-.\s]?\d{3}[-.\s]?\d{4}\b'
        for match in re.finditer(phone_pattern, text):
            pii_items.append({
                "category": "phone",
                "original": match.group(),
                "context": "Phone number"
            })
    
    # IP address pattern
    if "ip_address" not in EXCLUDED_CATEGORIES:
        ip_pattern = r'\b(?:\d{1,3}\.){3}\d{1,3}\b'
        for match in re.finditer(ip_pattern, text):
            pii_items.append({
                "category": "ip_address",
                "original": match.group(),
                "context": "IP address"
            })
    
    return pii_items


# ============================================================
# API Endpoints
# ============================================================

@app.get("/")
async def root():
    return {"message": "Redact API", "version": "1.0.0"}


@app.get("/health")
async def health_check():
    return {"status": "healthy"}


@app.get("/api/categories")
async def get_categories():
    """Get all available PII categories."""
    return {"categories": PII_CATEGORIES}


@app.post("/api/redact")
async def redact_text(request: RedactionRequest):
    """Redact PII from provided text."""
    
    if not request.text.strip():
        raise HTTPException(status_code=400, detail="Text cannot be empty")
    
    if len(request.text) > MAX_FILE_SIZE:
        raise HTTPException(status_code=400, detail="Text too large")
    
    # Generate ID
    result_id = str(uuid.uuid4())[:8]
    
    # Process with Claude
    redacted_text, pii_items, summary = detect_and_redact_pii(
        request.text,
        request.categories,
        request.custom_instructions
    )
    
    # Create result
    result = RedactionResult(
        id=result_id,
        filename="direct_input.txt",
        original_text=request.text,
        redacted_text=redacted_text,
        pii_found=[item.model_dump() for item in pii_items],
        summary=summary,
        created_at=datetime.utcnow().isoformat()
    )
    
    results[result_id] = result
    
    # Save redacted text
    output_path = OUTPUT_DIR / f"{result_id}_redacted.txt"
    output_path.write_text(redacted_text, encoding="utf-8")
    
    return result


@app.post("/api/redact/file")
async def redact_file(
    file: UploadFile = File(...),
    categories: Optional[str] = Form(None),
    custom_instructions: Optional[str] = Form(None)
):
    """Upload and redact a text file."""
    
    # Validate file type
    if not file.filename.endswith(('.txt', '.text', '.md', '.csv')):
        raise HTTPException(
            status_code=400,
            detail="Only text files are supported (.txt, .text, .md, .csv)"
        )
    
    # Read file content
    try:
        content = await file.read()
        text = content.decode('utf-8')
    except UnicodeDecodeError:
        raise HTTPException(status_code=400, detail="File must be UTF-8 encoded text")
    
    if len(text) > MAX_FILE_SIZE:
        raise HTTPException(status_code=400, detail="File too large (max 10MB)")
    
    if not text.strip():
        raise HTTPException(status_code=400, detail="File is empty")
    
    # Parse categories if provided
    category_list = None
    if categories:
        category_list = [c.strip() for c in categories.split(",") if c.strip()]
    
    # Generate ID
    result_id = str(uuid.uuid4())[:8]
    
    # Save original file
    original_path = UPLOAD_DIR / f"{result_id}_original.txt"
    original_path.write_text(text, encoding="utf-8")
    
    # Process with Claude
    print(f"[{result_id}] Processing file: {file.filename} ({len(text)} chars)")
    redacted_text, pii_items, summary = detect_and_redact_pii(
        text,
        category_list,
        custom_instructions
    )
    print(f"[{result_id}] Found {len(pii_items)} PII items")
    
    # Create result
    result = RedactionResult(
        id=result_id,
        filename=file.filename,
        original_text=text,
        redacted_text=redacted_text,
        pii_found=[item.model_dump() for item in pii_items],
        summary=summary,
        created_at=datetime.utcnow().isoformat()
    )
    
    results[result_id] = result
    
    # Save redacted text
    output_path = OUTPUT_DIR / f"{result_id}_redacted.txt"
    output_path.write_text(redacted_text, encoding="utf-8")
    
    return result


@app.get("/api/results/{result_id}")
async def get_result(result_id: str):
    """Get a redaction result by ID."""
    if result_id not in results:
        raise HTTPException(status_code=404, detail="Result not found")
    return results[result_id]


@app.get("/api/results/{result_id}/download")
async def download_redacted(result_id: str):
    """Download the redacted text file."""
    if result_id not in results:
        raise HTTPException(status_code=404, detail="Result not found")
    
    result = results[result_id]
    output_path = OUTPUT_DIR / f"{result_id}_redacted.txt"
    
    if not output_path.exists():
        output_path.write_text(result.redacted_text, encoding="utf-8")
    
    # Generate filename
    original_name = Path(result.filename).stem
    download_name = f"{original_name}_redacted.txt"
    
    return FileResponse(
        output_path,
        media_type="text/plain",
        filename=download_name
    )


@app.get("/api/results/{result_id}/report")
async def get_report(result_id: str):
    """Get a detailed redaction report."""
    if result_id not in results:
        raise HTTPException(status_code=404, detail="Result not found")
    
    result = results[result_id]
    
    report = f"""PII REDACTION REPORT
{'=' * 50}
File: {result.filename}
Date: {result.created_at}
Result ID: {result.id}

SUMMARY
{'-' * 50}
Total PII items found: {len(result.pii_found)}

"""
    
    for category, data in result.summary.items():
        report += f"{data['icon']} {data['label']}: {data['count']}\n"
    
    report += f"""
DETAILED FINDINGS
{'-' * 50}
"""
    
    for i, item in enumerate(result.pii_found, 1):
        cat_info = PII_CATEGORIES.get(item["category"], PII_CATEGORIES["other"])
        report += f"""
{i}. {cat_info['icon']} {cat_info['label']}
   Original: {item['original']}
   Replaced with: {item['replacement']}
   Context: {item.get('context', 'N/A')}
"""
    
    return PlainTextResponse(report)


@app.delete("/api/results/{result_id}")
async def delete_result(result_id: str):
    """Delete a result and its files."""
    if result_id not in results:
        raise HTTPException(status_code=404, detail="Result not found")
    
    # Delete files
    for pattern in [f"{result_id}*"]:
        for dir_path in [UPLOAD_DIR, OUTPUT_DIR]:
            for f in dir_path.glob(pattern):
                f.unlink()
    
    del results[result_id]
    return {"message": "Result deleted"}


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8001)
