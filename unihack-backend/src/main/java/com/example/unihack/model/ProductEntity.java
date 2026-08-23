// So you can save your extracted products into the H2 database and view them later via your API.
package com.example.unihack.model;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Data;

@Entity
@Table(name = "products")
@Data
public class ProductEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    private String partNumber;
    private String brand;
    private String productName;

    // "needs_review" | "resolved_pending_approval" | "verified"
    private String status = "needs_review";

    @Column(columnDefinition = "TEXT")
    private String rawSpecifications; // Full Groq JSON response

    @Column(columnDefinition = "TEXT")
    private String conflictTraceJson; // Conflict-specific structured data

    @Column(columnDefinition = "TEXT")
    private String resolvedValuesJson; // Human-chosen values per field (audit trail)

    private double confidenceScore;
    private boolean needsReview;
}