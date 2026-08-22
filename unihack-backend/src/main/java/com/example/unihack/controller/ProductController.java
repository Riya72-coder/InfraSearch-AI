package com.example.unihack.controller;

import java.util.List;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import com.example.unihack.dto.ProductDTO;
import com.example.unihack.model.ProductEntity;
import com.example.unihack.repository.ProductRepository;
import com.example.unihack.service.ExtractionService;
import com.example.unihack.service.ValidationService;

@RestController
@RequestMapping("/api/products")
@CrossOrigin(origins = "*") // Allows React frontend to connect seamlessly
public class ProductController {

    @Autowired
    private ExtractionService extractionService;

    @Autowired
    private ValidationService validationService;

    @Autowired
    private ProductRepository productRepository;

    @PostMapping("/upload")
    public ResponseEntity<ProductDTO> uploadDatasheet(@RequestParam("file") MultipartFile file) {
        try {
            // Step 1: Extract text from PDF using PDFBox
            String rawText = extractionService.extractTextFromPDF(file);
            if (rawText == null || rawText.trim().isEmpty()) {
                return ResponseEntity.badRequest().build(); // or throw meaningful error
            }
            System.out.println("Raw PDF text: " + rawText.substring(0, Math.min(500, rawText.length())));

            // Step 2: Send text to Gemini API for structured extraction
            String aiJsonResponse = extractionService.callGeminiForProductIntelligence(rawText);

            com.fasterxml.jackson.databind.ObjectMapper mapper = new com.fasterxml.jackson.databind.ObjectMapper();
            com.fasterxml.jackson.databind.JsonNode rootNode = mapper.readTree(aiJsonResponse);

            // Step 3: Dynamically extract real values from Gemini's response text
            ProductDTO product = new ProductDTO();
            product.setPartNumber(rootNode.path("partNumber").asText("UNKNOWN-PART"));
            product.setBrand(rootNode.path("brand").asText("Unknown Manufacturer"));
            product.setProductName(rootNode.path("productName").asText("Extracted Industrial Asset"));
            double confidence = rootNode.path("confidenceScore").asDouble(0.95);
            product.setConfidenceScore(confidence);
            product.setNeedsReview(rootNode.path("needsReview").asBoolean(false));

            // Step 4: Run Validation and Enrichment rules
            ProductDTO validatedProduct = validationService.validateAndEnrich(product);

            // Step 5: Save real data to H2 Database as an Entity
            ProductEntity entity = new ProductEntity();
            entity.setPartNumber(validatedProduct.getPartNumber());
            entity.setBrand(validatedProduct.getBrand());
            entity.setProductName(validatedProduct.getProductName());
            entity.setRawSpecifications(aiJsonResponse);
            entity.setConfidenceScore(validatedProduct.getConfidenceScore());
            entity.setNeedsReview(validatedProduct.isNeedsReview());

            productRepository.save(entity);

            return ResponseEntity.ok(validatedProduct);

        } catch (Exception e) {
            e.printStackTrace();
            return ResponseEntity.internalServerError().build();
        }
    }

    // Robust helper to extract values from Gemini's text/JSON output
    private String extractJsonValue(String json, String key, String fallback) {
        try {
            int keyIndex = json.indexOf("\"" + key + "\"");
            if (keyIndex == -1)
                keyIndex = json.indexOf("'" + key + "'");
            if (keyIndex == -1)
                return fallback;

            int colonIndex = json.indexOf(":", keyIndex);
            int firstQuote = json.indexOf("\"", colonIndex);
            int secondQuote = json.indexOf("\"", firstQuote + 1);

            if (firstQuote != -1 && secondQuote != -1) {
                return json.substring(firstQuote + 1, secondQuote);
            }
        } catch (Exception ignored) {
        }
        return fallback;
    }

    @GetMapping("/all")
    public ResponseEntity<List<ProductEntity>> getAllProducts() {
        return ResponseEntity.ok(productRepository.findAll());
    }
}