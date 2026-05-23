const { RekognitionClient, DetectLabelsCommand, DetectTextCommand, RecognizeCelebritiesCommand } = require("@aws-sdk/client-rekognition");
const { S3Client, HeadObjectCommand } = require("@aws-sdk/client-s3");
const { DynamoDBClient, PutItemCommand, GetItemCommand } = require("@aws-sdk/client-dynamodb");

const rekognition = new RekognitionClient({ region: "ap-south-1" });
const s3Client = new S3Client({ region: "ap-south-1" });
const dynamo = new DynamoDBClient({ region: "ap-south-1" });
const TABLE = process.env.TABLE_NAME;

const BLOCKED_LABEL_TAGS = [
  "Driving License","Id Cards","Credit Card","Debit Card","Document","Text",
  "Paper","Label","Symbol","Person","Face","Head","Selfie","Adult",
  "Female","Male","Finger","Hand","Arm"
];

async function alreadyProcessed(userId, imageId) {
  try {
    const result = await dynamo.send(new GetItemCommand({
      TableName: TABLE,
      Key: { userId: { S: userId }, imageId: { S: imageId } }
    }));
    return !!result.Item;
  } catch(e) { return false; }
}

async function getS3Metadata(bucket, key) {
  try {
    const result = await s3Client.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
    return result.Metadata || {};
  } catch(e) { return {}; }
}

function detectDocType(text) {
  const t = text.toLowerCase();
  if (t.includes("aadhaar") || t.includes("aadhar") || t.includes("uidai")) return "Aadhaar";
  if (t.includes("permanent account") || t.includes("income tax")) return "PAN Card";
  if (t.includes("driving") && t.includes("licen")) return "Driving Licence";
  if (t.includes("passport")) return "Passport";
  if (t.includes("voter") || t.includes("election commission")) return "Voter ID";
  if (t.includes("resume") || t.includes("curriculum vitae") ||
      (t.includes("experience") && t.includes("education")) ||
      (t.includes("skills") && t.includes("education")) ||
      (t.includes("summary") && t.includes("experience"))) return "Resume";
  if (t.includes("invoice") || t.includes("gst")) return "Invoice";
  if (t.includes("certificate")) return "Certificate";
  if (t.includes("salary") || t.includes("payslip")) return "Salary Slip";
  if (t.includes("bank statement") || t.includes("account statement")) return "Bank Statement";
  if (t.includes("prescription") || t.includes("medicine")) return "Prescription";
  if (t.includes("admit card") || t.includes("hall ticket")) return "Admit Card";
  if (t.includes("marksheet") || t.includes("mark sheet")) return "Marksheet";
  if (t.includes("insurance") || t.includes("policy number")) return "Insurance";
  if (t.trim().length > 20) return "Document";
  return null;
}

function extractImportantWords(text) {
  const stopWords = new Set([
    "the","and","for","are","but","not","you","all","any","can","was",
    "one","our","out","day","get","has","him","his","how","its","may",
    "new","now","old","see","two","who","did","let","put","say","she",
    "too","use","www","http","https","com","email","phone","address",
    "mobile","date","sir","dear","from","with","this","that","have",
    "been","your","they","will","were","what","when","which","where",
    "there","these","those","than","then","into","over","also","more",
    "some","such","only","other","after","before","about","like","just"
  ]);
  const words = text.toLowerCase()
    .replace(/[^a-zA-Z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(w => w.length > 2)
    .filter(w => !stopWords.has(w));
  const freq = {};
  words.forEach(w => freq[w] = (freq[w] || 0) + 1);
  return Object.entries(freq)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 15)
    .map(([w]) => w);
}

exports.handler = async (event) => {
  for (const record of event.Records) {
    try {
      const bucket = record.s3.bucket.name;
      const key = decodeURIComponent(record.s3.object.key.replace(/\+/g, " "));
      const parts = key.split("/");
      const userId = parts[1];
      const imageId = parts[2];
      const fileName = parts[3] || "";

      console.log("Processing:", fileName, "imageId:", imageId);

      const exists = await alreadyProcessed(userId, imageId);
      if (exists) {
        console.log("Already processed, skipping:", imageId);
        continue;
      }

      const [rekLabels, rekText, rekCelebs, metadata] = await Promise.all([
        rekognition.send(new DetectLabelsCommand({
          Image: { S3Object: { Bucket: bucket, Name: key } },
          MaxLabels: 30,
          MinConfidence: 60,
        })),
        rekognition.send(new DetectTextCommand({
          Image: { S3Object: { Bucket: bucket, Name: key } }
        })).catch(() => ({ TextDetections: [] })),
        rekognition.send(new RecognizeCelebritiesCommand({
          Image: { S3Object: { Bucket: bucket, Name: key } }
        })).catch(() => ({ CelebrityFaces: [] })),
        getS3Metadata(bucket, key)
      ]);

      const allLabels = rekLabels.Labels.map(l => l.Name);

      const celebrities = rekCelebs.CelebrityFaces || [];
      const celebNames = celebrities
        .filter(c => c.MatchConfidence >= 80)
        .map(c => c.Name);
      const celebCategories = celebrities
        .filter(c => c.MatchConfidence >= 80)
        .flatMap(c => c.KnownGender?.Type ? [c.KnownGender.Type] : []);

      console.log("Labels:", allLabels);
      console.log("Celebrities:", celebNames);

      const allLines = rekText.TextDetections
        .filter(t => t.Type === "LINE")
        .map(t => t.DetectedText);
      const fullText = allLines.join(" ");

      const docType = detectDocType(fullText) ||
        (celebNames.length > 0 ? "Celebrity Photo" : "Photo");

      const importantWords = extractImportantWords(fullText);
      const cleanLabels = allLabels.filter(t => !BLOCKED_LABEL_TAGS.includes(t));

      const uploadDate     = metadata.uploaddate || "";
      const uploadTime     = metadata.uploadtime || "";
      const uploadTimestamp= metadata.uploadtimestamp || "";
      const uploadDay      = metadata.uploadday || "";
      const uploadMonth    = metadata.uploadmonth || "";
      const uploadYear     = metadata.uploadyear || "";
      const uploadIsoDate  = metadata.uploadisodate || "";
      const locationVillage  = metadata.locationvillage || "";
      const locationTown     = metadata.locationtown || "";
      const locationCity     = metadata.locationcity || "";
      const locationCounty   = metadata.locationcounty || "";
      const locationDistrict = metadata.locationdistrict || "";
      const locationState    = metadata.locationstate || "";
      const locationCountry  = metadata.locationcountry || "";
      const locationPincode  = metadata.locationpincode || "";
      const locationLocalArea= metadata.locationlocalarea || "";
      const locationDisplay  = metadata.locationdisplay || "";
      const latitude         = metadata.latitude || "";
      const longitude        = metadata.longitude || "";

      const allTags = new Set([
        ...cleanLabels,
        ...importantWords,
        ...celebNames,
      ]);

      if (celebNames.length > 0) {
        allTags.add("Celebrity");
        allTags.add("Famous Person");
        celebNames.forEach(name => {
          allTags.add(name);
          name.split(" ").forEach(part => {
            if (part.length > 2) allTags.add(part);
          });
        });
      }

      if (docType !== "Photo" && docType !== "Celebrity Photo") allTags.add(docType);
      if (uploadDate) allTags.add(uploadDate);
      if (uploadMonth) allTags.add(uploadMonth);
      if (uploadYear) allTags.add(uploadYear);
      if (uploadDay) allTags.add(uploadDay);
      if (locationLocalArea) allTags.add(locationLocalArea);
      if (locationDistrict) allTags.add(locationDistrict);
      if (locationState) allTags.add(locationState);
      if (allLabels.some(t => ["Dog","Canine","Puppy"].includes(t))) allTags.add("Dog");
      if (allLabels.some(t => ["Cat","Feline","Kitten"].includes(t))) allTags.add("Cat");
      if (allLabels.some(t => ["Dog","Cat","Canine","Feline","Animal","Pet","Bird"].includes(t))) allTags.add("Animal");

      const uniqueTags = [...allTags].filter(Boolean);

      await dynamo.send(new PutItemCommand({
        TableName: TABLE,
        Item: {
          userId:           { S: userId },
          imageId:          { S: imageId },
          s3Key:            { S: key },
          fileName:         { S: fileName },
          tags:             { SS: uniqueTags.length > 0 ? uniqueTags : ["Untagged"] },
          docType:          { S: docType },
          uploadDate:       { N: String(Date.now()) },
          uploadDateStr:    { S: uploadDate },
          uploadTime:       { S: uploadTime },
          uploadTimestamp:  { S: uploadTimestamp },
          uploadDay:        { S: uploadDay },
          uploadMonth:      { S: uploadMonth },
          uploadYear:       { S: uploadYear },
          uploadIsoDate:    { S: uploadIsoDate },
          locationVillage:  { S: locationVillage },
          locationTown:     { S: locationTown },
          locationCity:     { S: locationCity },
          locationCounty:   { S: locationCounty },
          locationDistrict: { S: locationDistrict },
          locationState:    { S: locationState },
          locationCountry:  { S: locationCountry },
          locationPincode:  { S: locationPincode },
          locationLocalArea:{ S: locationLocalArea },
          locationDisplay:  { S: locationDisplay },
          latitude:         { S: latitude },
          longitude:        { S: longitude },
          fullText:         { S: fullText.substring(0, 1000) },
          celebrities:      { S: JSON.stringify(celebNames) },
        },
      }));

      console.log("Saved:", docType,
        "celebs:", celebNames,
        "tags:", uniqueTags.length);

    } catch (err) {
      console.error("Error:", err);
    }
  }
};
