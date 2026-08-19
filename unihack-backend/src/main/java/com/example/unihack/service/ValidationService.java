package com.example.unihack.service;

import com.example.unihack.dto.ProductDTO;
import org.springframework.stereotype.Service;

import java.util.Map;

@Service
public class ValidationService {

    public ProductDTO validateAndEnrich(ProductDTO product) {
        // Rule 1: Check if critical mandatory fields are missing
        if (product.getPartNumber() == null || product.getPartNumber().isEmpty() ||
            product.getBrand() == null || product.getBrand().isEmpty()) {
            product.setNeedsReview(true);
        }

        // Rule 2: Confidence threshold evaluation
        if (product.getConfidenceScore() < 0.75) {
            product.setNeedsReview(true);
        }

        // Rule 3: Simple unit normalization / enrichment example for specs
        Map<String, String> specs = product.getTechnicalSpecifications();
        if (specs != null) {
            // Example: If a dimension spec uses inches, normalize or flag it
            for (Map.Entry<String, String> entry : specs.entrySet()) {
                String key = entry.getKey().toLowerCase();
                String value = entry.getValue();
                
                if ((key.contains("length") || key.contains("width") || key.contains("dimension")) 
                    && value.toLowerCase().contains("in")) {
                    // Logic to standardize format or mark for validation
                    product.setNeedsReview(true); // Flag for human validation if units need conversion
                }
            }
        }

        return product;
    }
}