// Because data flow starts with your schema. This defines the clean JSON structure your AI will return.
package com.example.unihack.dto;

import java.util.Map;

import lombok.Data;

@Data
public class ProductDTO {
    private String partNumber;
    private String brand;
    private String productName;
    private Map<String, String> technicalSpecifications; // e.g., Voltage, Material, Dimensions
    private double confidenceScore;
    private boolean needsReview;
    // "needs_review" | "resolved_pending_approval" | "verified"
    private String status;
}