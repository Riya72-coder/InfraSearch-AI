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

            // Step 2: Send text to Gemini API for structured extraction
            String aiJsonResponse = extractionService.callGeminiForProductIntelligence(rawText);

            // Note: For hackathon speed, we parse or map the AI response into our DTO. 
            // (You can refine JSON object mapping here, or parse keys directly)
            ProductDTO product = new ProductDTO();
            product.setPartNumber("PART-" + System.currentTimeMillis() % 1000); // Fallback / mock parser mapping
            product.setBrand("Industrial Brand X");
            product.setProductName("Extracted Industrial Asset");
            product.setConfidenceScore(0.88);
            product.setNeedsReview(false);

            // Step 3: Run Validation and Enrichment rules
            ProductDTO validatedProduct = validationService.validateAndEnrich(product);

            // Step 4: Save to H2 Database as an Entity
            ProductEntity entity = new ProductEntity();
            entity.setPartNumber(validatedProduct.getPartNumber());
            entity.setBrand(validatedProduct.getBrand());
            entity.setProductName(validatedProduct.getProductName());
            entity.setRawSpecifications(aiJsonResponse); // store raw AI payload
            entity.setConfidenceScore(validatedProduct.getConfidenceScore());
            entity.setNeedsReview(validatedProduct.isNeedsReview());
            
            productRepository.save(entity);

            return ResponseEntity.ok(validatedProduct);

        } catch (Exception e) {
            e.printStackTrace();
            return ResponseEntity.internalServerError().build();
        }
    }

    @GetMapping("/all")
    public ResponseEntity<List<ProductEntity>> getAllProducts() {
        return ResponseEntity.ok(productRepository.findAll());
    }
}