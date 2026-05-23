const { DynamoDBClient, QueryCommand } = require("@aws-sdk/client-dynamodb");

const dynamo = new DynamoDBClient({ region: "ap-south-1" });
const TABLE = process.env.TABLE_NAME;

const SYNONYMS = {
  "cv": "resume", "curriculum vitae": "resume",
  "aadhar": "aadhaar", "adhaar": "aadhaar", "adhar": "aadhaar",
  "pan": "pan card", "driving license": "driving licence",
  "dl": "driving licence", "voter card": "voter id",
  "payslip": "salary slip", "pay slip": "salary slip",
  "dog": "dog", "dogs": "dog", "puppy": "dog", "canine": "dog",
  "cat": "cat", "cats": "cat", "kitten": "cat", "feline": "cat",
  "animal": "animal", "animals": "animal",
  "flower": "flower", "flowers": "flower",
  "celebrity": "celebrity", "celeb": "celebrity",
};

function normalizeQuery(q) {
  const lower = q.toLowerCase().trim();
  return SYNONYMS[lower] || lower;
}

function itemMatchesQuery(item, normalizedQ) {
  const docType = item.docType.toLowerCase();
  const tags = item.tags.map(t => t.toLowerCase());
  const fileName = item.fileName.toLowerCase();
  const fullText = item.fullText.toLowerCase();

  if (docType === normalizedQ) return true;
  if (docType.includes(normalizedQ) && normalizedQ.length > 3) return true;
  if (tags.includes(normalizedQ)) return true;
  if (tags.some(t => t === normalizedQ)) return true;
  if (tags.some(t => t.includes(normalizedQ) && normalizedQ.length >= 4)) return true;
  if (fileName.includes(normalizedQ) && normalizedQ.length >= 3) return true;

  const words = normalizedQ.split(/\s+/);
  if (words.length > 1) {
    return words.every(w =>
      docType.includes(w) ||
      tags.some(t => t.includes(w)) ||
      fullText.includes(w)
    );
  }

  if (normalizedQ.length >= 5 && fullText.includes(normalizedQ)) return true;

  return false;
}

function formatDateForSearch(isoDate) {
  if (!isoDate) return null;
  const [year, month, day] = isoDate.split("-");
  return `${day}/${month}/${year}`;
}

exports.handler = async (event) => {
  try {
    const body = JSON.parse(event.body || "{}");
    const { userId, query, date, location } = body;

    if (!userId) {
      return {
        statusCode: 400,
        headers: { "Access-Control-Allow-Origin": "*" },
        body: JSON.stringify({ error: "userId required" })
      };
    }

    const result = await dynamo.send(new QueryCommand({
      TableName: TABLE,
      KeyConditionExpression: "userId = :uid",
      ExpressionAttributeValues: { ":uid": { S: userId } },
    }));

    let items = (result.Items || []).map(item => ({
      imageId:          item.imageId?.S || "",
      userId:           item.userId?.S || "",
      fileName:         item.fileName?.S || "",
      s3Key:            item.s3Key?.S || "",
      docType:          item.docType?.S || "Unknown",
      uploadDate:       item.uploadDate?.N || "0",
      uploadDateStr:    item.uploadDateStr?.S || "",
      uploadTime:       item.uploadTime?.S || "",
      uploadDay:        item.uploadDay?.S || "",
      uploadMonth:      item.uploadMonth?.S || "",
      uploadYear:       item.uploadYear?.S || "",
      uploadIsoDate:    item.uploadIsoDate?.S || "",
      locationLocalArea:item.locationLocalArea?.S || "",
      locationDistrict: item.locationDistrict?.S || "",
      locationCity:     item.locationCity?.S || "",
      locationState:    item.locationState?.S || "",
      locationCountry:  item.locationCountry?.S || "",
      locationPincode:  item.locationPincode?.S || "",
      locationDisplay:  item.locationDisplay?.S || "",
      tags:             item.tags?.SS || [],
      fullText:         item.fullText?.S || "",
      celebrities:      item.celebrities?.S || "[]",
    }));

    items.sort((a, b) => Number(b.uploadDate) - Number(a.uploadDate));

    if (date) {
      const searchDate = formatDateForSearch(date);
      items = items.filter(item =>
        item.uploadDateStr === searchDate ||
        item.uploadIsoDate === date
      );
    }

    if (location && location.trim()) {
      const loc = location.toLowerCase().trim();
      items = items.filter(item => {
        const locFields = [
          item.locationLocalArea, item.locationDistrict,
          item.locationCity, item.locationState,
          item.locationCountry, item.locationPincode,
          item.locationDisplay
        ].filter(Boolean).map(f => f.toLowerCase());
        return locFields.some(f => f.includes(loc) || loc.includes(f));
      });
    }

    if (query && query.trim()) {
      const normalizedQ = normalizeQuery(query.trim());
      items = items.filter(item => itemMatchesQuery(item, normalizedQ));
    }

    return {
      statusCode: 200,
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ items, count: items.length }),
    };
  } catch (err) {
    console.error(err);
    return {
      statusCode: 500,
      headers: { "Access-Control-Allow-Origin": "*" },
      body: JSON.stringify({ error: err.message })
    };
  }
};
