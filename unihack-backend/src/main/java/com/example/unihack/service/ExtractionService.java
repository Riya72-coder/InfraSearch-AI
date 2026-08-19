package com.example.unihack.service;

import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.text.PDFTextStripper;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;

@Service
public class ExtractionService {

    // Using Gemini Flash - fast, accurate, and handles large context windows for PDFs
    private static final String GEMINI_API_URL = "https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=";
    
    // Put your Gemini API key here (or map it from application.properties)
    private static final String API_KEY = "YOUR_GEMINI_API_KEY";

    public String extractTextFromPDF(MultipartFile file) throws IOException {
        try (PDDocument document = Loader.loadPDF(file.getBytes())) {
            PDFTextStripper stripper = new PDFTextStripper();
            return stripper.getText(document);
        }
    }

    public String callGeminiForProductIntelligence(String rawPdfText) throws Exception {
        HttpClient client = HttpClient.newHttpClient();
        
        String prompt = "You are an industrial product intelligence AI. Extract clean structured data from this product datasheet text. " +
                "Return ONLY a valid JSON object with keys: partNumber, brand, productName, technicalSpecifications (a map of key-value pairs), " +
                "confidenceScore (a decimal between 0.0 and 1.0), and needsReview (boolean true if any key specs are missing). " +
                "Here is the text:\n" + rawPdfText;

        // Constructing the JSON payload for Gemini API
        String requestBody = "{ \"contents\": [{ \"parts\": [{ \"text\": " + escapeJson(prompt) + " }] }] }";

        HttpRequest request = HttpRequest.newBuilder()
                .uri(URI.create(GEMINI_API_URL + API_KEY))
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(requestBody))
                .build();

        HttpResponse<String> response = client.send(request, HttpResponse.BodyHandlers.ofString());
        return response.body();
    }

    private String escapeJson(String text) {
        return "\"" + text.replace("\"", "\\\"").replace("\n", " ").replace("\r", "") + "\"";
    }
}