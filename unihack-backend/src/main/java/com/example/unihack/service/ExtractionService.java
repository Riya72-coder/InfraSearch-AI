package com.example.unihack.service;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;

import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.text.PDFTextStripper;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;

@Service
public class ExtractionService {

    private static final String GROQ_API_URL = "https://api.groq.com/openai/v1/chat/completions";

    @Value("${groq.api.key:}")
    private String apiKey;

    public String extractTextFromPDF(MultipartFile file) throws IOException {
        try (PDDocument document = Loader.loadPDF(file.getBytes())) {
            PDFTextStripper stripper = new PDFTextStripper();
            return stripper.getText(document);
        }
    }

    public String callGroqForProductIntelligence(String rawPdfText) throws Exception {
        HttpClient client = HttpClient.newHttpClient();

        String prompt = "You are an industrial product intelligence AI. Extract clean structured data from this datasheet text. "
                + "Carefully check for any conflicting, ambiguous, or inconsistent values across different sections or fragments "
                + "(e.g., different weights, voltages, speeds, efficiency ratings, dimensions, certifications). "
                + "Return ONLY a valid JSON object (no markdown, no explanation) with these exact keys:\n"
                + "- \"partNumber\": string (the product part number, model number, catalog number, type code, or item reference — look for labels like 'Part No', 'Model', 'Type', 'Cat. No', 'Item No', 'Reference', 'Order Code', or any alphanumeric identifier. NEVER return 'UNKNOWN' — if truly not found, infer from the product name or return the most specific identifier available)\n"
                + "- \"brand\": string (manufacturer or brand name)\n"
                + "- \"productName\": string (full product name)\n"
                + "- \"technicalSpecifications\": object (key-value pairs of all extracted specs like voltage, weight, dimensions, etc.)\n"
                + "- \"confidenceScore\": number (between 0.0 and 1.0, lower if data is sparse or conflicts exist)\n"
                + "- \"needsReview\": boolean (true if ANY conflicts or missing critical data found)\n"
                + "- \"conflictTitle\": string (short summary of the main conflict, e.g. 'Weight Discrepancy' or 'No Conflicts Found')\n"
                + "- \"conflictDescription\": string (detailed explanation of what values conflict and where they appear)\n"
                + "- \"discrepantValues\": array of objects, each with {\"attribute\": string, \"sourceA\": string, \"sourceB\": string} "
                + "representing each specific conflicting pair found. If no conflicts, return an empty array [].\n\n"
                + "Here is the datasheet text:\n" + rawPdfText;

        ObjectMapper mapper = new ObjectMapper();

        String requestBody = mapper.writeValueAsString(
                mapper.createObjectNode()
                        .put("model", "groq/compound-mini")
                        .<ObjectNode>set("messages",
                                mapper.createArrayNode().add(
                                        mapper.createObjectNode()
                                                .put("role", "user")
                                                .put("content", prompt))));

        HttpRequest request = HttpRequest.newBuilder()
                .uri(URI.create(GROQ_API_URL))
                .header("Content-Type", "application/json")
                .header("Authorization", "Bearer " + apiKey)
                .POST(HttpRequest.BodyPublishers.ofString(requestBody))
                .build();

        HttpResponse<String> response = client.send(request, HttpResponse.BodyHandlers.ofString());

        JsonNode rootNode = mapper.readTree(response.body());

        try {
            String innerText = rootNode.path("choices").get(0).path("message").path("content").asText();
            // Strip thinking tags from models that include them
            if (innerText.contains("</think>")) {
                innerText = innerText.substring(innerText.indexOf("</think>") + 8);
            }
            return innerText.replace("```json", "").replace("```", "").trim();
        } catch (Exception e) {
            System.err.println("Groq API error body: " + response.body());
            throw new RuntimeException("Groq extraction failed: " + response.body());
        }
    }
}