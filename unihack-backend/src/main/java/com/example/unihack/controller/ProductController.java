package com.example.unihack.controller;

import java.util.List;
import java.util.Map;
import java.util.Optional;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.example.unihack.dto.ProductDTO;
import com.example.unihack.model.ProductEntity;
import com.example.unihack.repository.ProductRepository;
import com.example.unihack.service.ExtractionService;
import com.example.unihack.service.ValidationService;

@RestController
@RequestMapping("/api/products")
@CrossOrigin(origins = "*")
public class ProductController {

    @Autowired
    private ExtractionService extractionService;

    @Autowired
    private ValidationService validationService;

    @Autowired
    private ProductRepository productRepository;

    // ─── Upload & Extract ────────────────────────────────────────────────────

    @PostMapping("/upload")
    public ResponseEntity<ProductDTO> uploadDatasheet(@RequestParam("file") MultipartFile file) {
        try {
            // Step 1: Extract text from PDF using PDFBox
            String rawText = extractionService.extractTextFromPDF(file);
            if (rawText == null || rawText.trim().isEmpty()) {
                return ResponseEntity.badRequest().build();
            }
            System.out.println("Raw PDF text: " + rawText.substring(0, Math.min(500, rawText.length())));

            // Step 2: Send text to Groq API for structured extraction
            String aiJsonResponse = extractionService.callGroqForProductIntelligence(rawText);
            System.out.println("Groq JSON response: " + aiJsonResponse);

            ObjectMapper mapper = new ObjectMapper();
            JsonNode jsonNode = mapper.readTree(aiJsonResponse);

            // ── Helper: reject generic "unknown" strings Groq sometimes returns ──
            java.util.function.BiFunction<String, String, String> sanitize = (raw, fallback) -> {
                if (raw == null || raw.isBlank()) return fallback;
                String lower = raw.strip().toLowerCase();
                if (lower.equals("unknown") || lower.equals("n/a") || lower.equals("not found")
                        || lower.equals("not available") || lower.equals("unknown-part")
                        || lower.startsWith("unknown ")) {
                    return fallback;
                }
                return raw.strip();
            };

            // Step 3: Extract product fields from Groq's dynamic JSON response
            ProductDTO product = new ProductDTO();
            String rawPartNumber  = jsonNode.path("partNumber").asText("");
            String rawProductName = jsonNode.path("productName").asText("Extracted Industrial Asset");
            String rawBrand       = jsonNode.path("brand").asText("");

            // If Groq can't find the part number, derive it from the product name
            String cleanProductName = sanitize.apply(rawProductName, "Extracted Industrial Asset");
            String cleanPartNumber  = sanitize.apply(rawPartNumber,
                    cleanProductName.replaceAll("\\s+", "-").toUpperCase());
            String cleanBrand       = sanitize.apply(rawBrand, "Unknown Manufacturer");

            product.setPartNumber(cleanPartNumber);
            product.setBrand(cleanBrand);
            product.setProductName(cleanProductName);
            product.setConfidenceScore(jsonNode.path("confidenceScore").asDouble(0.85));
            boolean hasConflicts = jsonNode.path("needsReview").asBoolean(false);
            product.setNeedsReview(hasConflicts);
            product.setStatus(hasConflicts ? "needs_review" : "verified");

            // Step 4: Run Validation and Enrichment rules
            ProductDTO validatedProduct = validationService.validateAndEnrich(product);

            // Step 5: Build conflict trace JSON from Groq's dynamic output
            JsonNode conflictTrace = mapper.createObjectNode()
                    .put("conflictTitle", jsonNode.path("conflictTitle").asText("No Conflicts Found"))
                    .put("conflictDescription", jsonNode.path("conflictDescription").asText("All values are consistent."))
                    .set("discrepantValues", jsonNode.path("discrepantValues").isMissingNode()
                            ? mapper.createArrayNode()
                            : jsonNode.path("discrepantValues"));

            // Step 6: Save to H2 Database
            ProductEntity entity = new ProductEntity();
            entity.setPartNumber(validatedProduct.getPartNumber());
            entity.setBrand(validatedProduct.getBrand());
            entity.setProductName(validatedProduct.getProductName());
            entity.setRawSpecifications(aiJsonResponse);
            entity.setConflictTraceJson(mapper.writeValueAsString(conflictTrace));
            entity.setConfidenceScore(validatedProduct.getConfidenceScore());
            entity.setNeedsReview(validatedProduct.isNeedsReview());
            entity.setStatus(validatedProduct.getStatus() != null ? validatedProduct.getStatus()
                    : (validatedProduct.isNeedsReview() ? "needs_review" : "verified"));

            productRepository.save(entity);

            return ResponseEntity.ok(validatedProduct);

        } catch (Exception e) {
            e.printStackTrace();
            return ResponseEntity.internalServerError().build();
        }
    }

    // ─── Resolve Conflict ─────────────────────────────────────────────────────
    // Accepts a dynamic map of { "fieldName": "chosen value" } from the reviewer.
    // Stores it for audit, clears conflict flags, sets status to resolved_pending_approval.

    @PatchMapping("/{id}/resolve")
    public ResponseEntity<?> resolveConflict(
            @PathVariable Long id,
            @RequestBody Map<String, String> resolvedFields) {

        Optional<ProductEntity> opt = productRepository.findById(id);
        if (opt.isEmpty()) {
            return ResponseEntity.notFound().build();
        }

        ProductEntity entity = opt.get();

        // Block if already approved
        if ("verified".equals(entity.getStatus())) {
            return ResponseEntity.badRequest()
                    .body(Map.of("error", "Product is already verified. No resolve needed."));
        }

        try {
            ObjectMapper mapper = new ObjectMapper();
            // Store the human-chosen values as JSON for audit trail
            entity.setResolvedValuesJson(mapper.writeValueAsString(resolvedFields));
            entity.setNeedsReview(false);
            entity.setStatus("resolved_pending_approval");
            productRepository.save(entity);

            return ResponseEntity.ok(Map.of(
                    "id", entity.getId(),
                    "status", entity.getStatus(),
                    "resolvedFields", resolvedFields,
                    "message", "Conflict resolved. Ready for approval."));
        } catch (Exception e) {
            e.printStackTrace();
            return ResponseEntity.internalServerError()
                    .body(Map.of("error", "Failed to save resolved values."));
        }
    }

    // ─── Approve ──────────────────────────────────────────────────────────────
    // Sets status to verified. Returns 400 if conflicts are still unresolved.

    @PatchMapping("/{id}/approve")
    public ResponseEntity<?> approveProduct(@PathVariable Long id) {
        Optional<ProductEntity> opt = productRepository.findById(id);
        if (opt.isEmpty()) {
            return ResponseEntity.notFound().build();
        }

        ProductEntity entity = opt.get();

        // Block approval if conflicts were never resolved
        if ("needs_review".equals(entity.getStatus())) {
            return ResponseEntity.badRequest()
                    .body(Map.of("error", "Cannot approve: unresolved conflicts remain. Please resolve first."));
        }

        entity.setStatus("verified");
        entity.setNeedsReview(false);
        productRepository.save(entity);

        return ResponseEntity.ok(Map.of(
                "id", entity.getId(),
                "status", entity.getStatus(),
                "message", "Product approved and verified successfully."));
    }

    // ─── Get All ──────────────────────────────────────────────────────────────

    @GetMapping("/all")
    public ResponseEntity<List<ProductEntity>> getAllProducts() {
        return ResponseEntity.ok(productRepository.findAll());
    }
}