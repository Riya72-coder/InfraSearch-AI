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

@Service
public class ExtractionService {

    // Using Groq (groq.com) — FREE tier, OpenAI-compatible API
    private static final String GROK_API_URL = "https://api.groq.com/openai/v1/chat/completions";

    @Value("${groq.api.key:}")
    private String apiKey;

    public String extractTextFromPDF(MultipartFile file) throws IOException {
        try (PDDocument document = Loader.loadPDF(file.getBytes())) {
            PDFTextStripper stripper = new PDFTextStripper();
            return stripper.getText(document);
        }
    }

    public String callGeminiForProductIntelligence(String rawPdfText) throws Exception {
        HttpClient client = HttpClient.newHttpClient();

        String prompt = "You are an industrial product intelligence AI. Extract clean structured data from this product datasheet text. "
                + "Return ONLY a valid JSON object with keys: partNumber, brand, productName, technicalSpecifications (a map of key-value pairs), "
                + "confidenceScore (a decimal between 0.0 and 1.0), and needsReview (boolean true if any key specs are missing). "
                + "Here is the text:\n" + rawPdfText;

        com.fasterxml.jackson.databind.ObjectMapper mapper = new com.fasterxml.jackson.databind.ObjectMapper();

        // Grok uses OpenAI-compatible messages format
        String requestBody = mapper.writeValueAsString(
                mapper.createObjectNode()
                        .put("model", "groq/compound-mini").<com.fasterxml.jackson.databind.node.ObjectNode>set(
                                "messages",
                                mapper.createArrayNode().add(
                                        mapper.createObjectNode()
                                                .put("role", "user")
                                                .put("content", prompt))));

        HttpRequest request = HttpRequest.newBuilder()
                .uri(URI.create(GROK_API_URL))
                .header("Content-Type", "application/json")
                .header("Authorization", "Bearer " + apiKey)
                .POST(HttpRequest.BodyPublishers.ofString(requestBody))
                .build();

        HttpResponse<String> response = client.send(request, HttpResponse.BodyHandlers.ofString());

        com.fasterxml.jackson.databind.JsonNode rootNode = mapper.readTree(response.body());

        try {
            String innerText = rootNode.path("choices").get(0).path("message").path("content").asText();
            if (innerText.contains("</think>")) {
                innerText = innerText.substring(innerText.indexOf("</think>") + 8);
            }
            return innerText.replace("```json", "").replace("```", "").trim();
        } catch (Exception e) {
            System.err.println("Groq API error body: " + response.body());
            throw new RuntimeException("Groq extraction failed: " + response.body());
        }
    }

    private String escapeJson(String text) {
        return "\"" + text.replace("\"", "\\\"").replace("\n", " ").replace("\r", "") + "\"";
    }
}